// Agendador, envios de visita (spec, "Visitas" e "Pipeline de entrada"). Os horários não ficam
// guardados como jobs: a cada passada, o envio vence quando o horário calculado passou e a marca
// em Visitas está vazia. Com a janela aberta e a conversa ativa, vira um Turn e o agente escreve.
// Com a janela fechada, em com_humano ou com o agente pausado (A51), sai um template. A marca e o job nascem na mesma transação.
import { CTX_SISTEMA, type Db, type Relogio, type Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { enfileirarTurno } from '../entrada/index.ts';
import { travarConversa } from '../fila/index.ts';
import { enfileirarEnvio, validarEnvio } from '../saida/index.ts';
import { instanteLocal } from '../visitas/index.ts';
import {
  escolherTemplate,
  FINALIDADE,
  IDIOMA_TEMPLATES,
  renderizarTemplate,
  variaveisDoCorpo,
  VARIAVEIS_CONHECIDAS,
  type EnvioVisita,
} from './templates.ts';

const HORA = 3600_000;
/** Hora local da segunda verificação, no dia seguinte ao da visita (A13). */
export const HORA_VERIFICACAO_2 = 10;
/** Sem relato esse tempo depois da segunda verificação, a visita fica sem_resultado. */
export const PRAZO_SEM_RESULTADO_MS = 24 * HORA;
const ROTULO_ATENDENTE_PADRAO = 'especialista do empreendimento';

const MARCA = {
  confirmacao: 'dataEnvioConfirmacao',
  lembrete: 'dataEnvioLembrete',
  verificacao1: 'dataEnvioVerificacao1',
  verificacao2: 'dataEnvioVerificacao2',
} as const satisfies Record<EnvioVisita, string>;

const TRIGGER = {
  confirmacao: 'confirmacao',
  lembrete: 'lembrete',
  verificacao1: 'verificacao',
  verificacao2: 'verificacao',
} as const satisfies Record<EnvioVisita, string>;

const ORDEM: EnvioVisita[] = ['confirmacao', 'lembrete', 'verificacao1', 'verificacao2'];

const formatadores = new Map<string, Intl.DateTimeFormat>();
function partes(d: Date, fuso: string) {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat('pt-BR', {
      timeZone: fuso,
      hourCycle: 'h23',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    formatadores.set(fuso, f);
  }
  return Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value])) as Record<string, string>;
}
const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** Quando cada envio vence e até quando ainda faz sentido. Depois disso é marcado como feito, sem sair. */
export function horariosDosEnvios(dataHora: Date, fuso: string): Record<EnvioVisita, { vence: Date; ate: Date }> {
  const t = dataHora.getTime();
  // 10h do dia seguinte ao da visita, no fuso do produto.
  const p = partes(dataHora, fuso);
  const mes = MESES.indexOf(p.month!) + 1;
  const verificacao2 = instanteLocal(Number(p.year), mes, Number(p.day) + 1, HORA_VERIFICACAO_2 * 60, fuso);
  const verificacao1 = new Date(t + HORA);
  return {
    confirmacao: { vence: new Date(t - 24 * HORA), ate: new Date(t - 2 * HORA) },
    lembrete: { vence: new Date(t - 2 * HORA), ate: dataHora },
    verificacao1: { vence: verificacao1, ate: verificacao2 },
    verificacao2: { vence: verificacao2, ate: new Date(verificacao2.getTime() + 24 * HORA) },
  };
}

/** "sábado, 12 de dezembro" e "15h" (ou "15h30"), no fuso do produto. */
export function dataEHoraPorExtenso(d: Date, fuso: string): { data: string; hora: string } {
  const p = partes(d, fuso);
  return {
    data: `${p.weekday}, ${p.day} de ${p.month}`,
    hora: p.minute === '00' ? `${Number(p.hour)}h` : `${Number(p.hour)}h${p.minute}`,
  };
}

export async function agendarEnviosDeVisita(
  db: Db,
  relogio: Relogio,
  opcoes: { agentePausado?: boolean } = {},
): Promise<void> {
  const agora = relogio.agora();
  const cliente = db.cliente(CTX_SISTEMA);
  // Visitas com algum envio ainda sem marca, da confirmação (24 h antes) até o fim da segunda verificação.
  const candidatas = await cliente.visitas.findMany({
    where: {
      status: { not: 'cancelada' },
      dataHora: { lte: new Date(agora.getTime() + 24 * HORA), gte: new Date(agora.getTime() - 4 * 24 * HORA) },
      OR: ORDEM.map((envio) => ({ [MARCA[envio]]: null })),
    },
    orderBy: [{ dataHora: 'asc' }, { id: 'asc' }],
    select: { id: true, conversaId: true },
  });
  for (const c of candidatas) {
    await cliente.$transaction(async (tx) => {
      await travarConversa(tx, c.conversaId);
      await agendarEnviosDaVisita(tx, c.id, relogio, opcoes.agentePausado ?? false);
    });
  }

  // Duas verificações sem resposta: a visita está consolidada, sem resultado.
  const semResposta = await cliente.visitas.findMany({
    where: {
      status: 'agendada',
      dataEnvioVerificacao2: { lte: new Date(agora.getTime() - PRAZO_SEM_RESULTADO_MS) },
      resultados: { none: {} },
    },
    select: { id: true, conversaId: true },
  });
  for (const v of semResposta) {
    await cliente.$transaction(async (tx) => {
      await travarConversa(tx, v.conversaId);
      const { count } = await tx.visitas.updateMany({
        where: { id: v.id, status: 'agendada', resultados: { none: {} } },
        data: { status: 'sem_resultado', updatedAt: agora },
      });
      if (count === 0) return;
      await registrarEvento(
        tx,
        { tipo: 'visita_sem_resultado', entidade: 'Visitas', entidadeId: v.id, ator: 'sistema' },
        relogio,
      );
    });
  }
}

/** Com a conversa travada. No máximo um envio sai por passada; os que perderam a hora só são marcados. */
async function agendarEnviosDaVisita(
  tx: Transacao,
  visitaId: string,
  relogio: Relogio,
  agentePausado: boolean,
): Promise<void> {
  const agora = relogio.agora();
  const visita = await tx.visitas.findUniqueOrThrow({
    where: { id: visitaId },
    include: {
      conversa: true,
      lead: { select: { nomeCompleto: true, nomePreferido: true, nomePerfil: true } },
      produto: true,
      resultados: { where: { origem: 'lead' }, select: { id: true }, take: 1 },
    },
  });
  if (visita.status === 'cancelada') return;
  const horarios = horariosDosEnvios(visita.dataHora, visita.produto.fusoHorario);
  const marcar = (envio: EnvioVisita) =>
    tx.visitas.update({ where: { id: visita.id }, data: { [MARCA[envio]]: agora, updatedAt: agora } });

  for (const envio of ORDEM) {
    if (visita[MARCA[envio]] || agora < horarios[envio].vence) continue;
    const antesDaVisita = envio === 'confirmacao' || envio === 'lembrete';
    // Perdeu a hora, a visita já foi consolidada antes de acontecer, ou o lead já contou como foi.
    const semSentido =
      agora >= horarios[envio].ate || (antesDaVisita ? visita.status !== 'agendada' : visita.resultados.length > 0);
    if (semSentido) {
      await marcar(envio);
      continue;
    }
    const { conversa } = visita;
    // Nada iniciado pela Thrust sai com opt-out. A marca fica vazia: se o lead agendar de novo, volta a valer.
    if (conversa.dataOptOut || conversa.dataPedidoOptOut) return;

    if (!agentePausado && conversa.status === 'ativa' && validarEnvio(conversa, 'thrust', agora).ok) {
      // O Agendador não cria Turn com outro pendente ou rodando na conversa: tenta no minuto seguinte (A2).
      const emCurso = await tx.turns.findFirst({
        where: { conversaId: conversa.id, status: { in: ['pendente', 'rodando'] } },
        select: { id: true },
      });
      if (emCurso) return;
      await tx.turns.create({
        data: {
          conversaId: conversa.id,
          visitaId: visita.id,
          trigger: TRIGGER[envio],
          status: 'pendente',
          runAt: agora,
          createdAt: agora,
          updatedAt: agora,
        },
      });
      await marcar(envio);
      await enfileirarTurno(tx, conversa.id, agora);
      return;
    }

    // O texto é o que a sincronização trouxe da Meta. Linha sem corpo não serve.
    const aprovados = await tx.templates.findMany({
      where: {
        waAccountId: conversa.waAccountId,
        finalidade: FINALIDADE[envio],
        idioma: IDIOMA_TEMPLATES,
        statusAprovacao: 'aprovado',
        corpo: { not: null },
      },
      select: { id: true, nome: true, corpo: true },
    });
    const template = escolherTemplate(aprovados);
    const variaveis = template ? variaveisDoCorpo(template.corpo!) : [];
    const variaveisDesconhecidas = variaveis.filter((v) => !(VARIAVEIS_CONHECIDAS as readonly string[]).includes(v));
    await marcar(envio);
    if (!template || variaveisDesconhecidas.length > 0) {
      // Sem template aprovado que o Agendador saiba preencher, o envio fora da janela não sai
      // (risco aceito no início do piloto).
      await registrarEvento(
        tx,
        {
          tipo: 'envio_visita_sem_template',
          entidade: 'Visitas',
          entidadeId: visita.id,
          ator: 'sistema',
          dados: template ? { envio, template: template.nome, variaveisDesconhecidas } : { envio },
        },
        relogio,
      );
      return;
    }
    const parametros = await parametrosDoTemplate(tx, visita, variaveis);
    const mensagem = await tx.mensagens.create({
      data: {
        conversaId: conversa.id,
        templateId: template.id,
        templateParametros: parametros,
        direcao: 'saida',
        origem: 'template',
        texto: renderizarTemplate(template.corpo!, parametros),
        status: 'pendente',
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true },
    });
    await enfileirarEnvio(tx, mensagem.id);
    return;
  }
}

const primeiroNome = (nome: string | null) => nome?.trim().split(/\s+/)[0] || null;

async function parametrosDoTemplate(
  tx: Transacao,
  visita: {
    leadId: string;
    produtoId: string;
    dataHora: Date;
    lead: { nomeCompleto: string | null; nomePreferido: string | null; nomePerfil: string | null };
    produto: {
      nome: string;
      endereco: string | null;
      bairro: string | null;
      enderecoVisita: string | null;
      fusoHorario: string;
      rotuloAtendente: string | null;
    };
  },
  variaveis: readonly string[],
): Promise<Record<string, string>> {
  const { produto } = visita;
  const { data, hora } = dataEHoraPorExtenso(visita.dataHora, produto.fusoHorario);
  // A persona definida para o lead no produto pode ter um rótulo próprio para quem atende.
  const qualificacao = await tx.qualificacoes.findUnique({
    where: { leadId_produtoId: { leadId: visita.leadId, produtoId: visita.produtoId } },
    select: { perfilComprador: { select: { rotuloAtendente: true } } },
  });
  // O local da visita (stand, central de vendas) vale sobre o endereço do produto.
  const endereco =
    produto.enderecoVisita ??
    [produto.endereco, produto.bairro].filter((p, i, todos) => p && !(i === 1 && todos[0]?.includes(p))).join(', ');
  const todos: Record<string, string> = {
    // O primeiro nome: o completo, se houver; senão o que o lead deu na conversa; senão o do perfil do WhatsApp.
    nome:
      primeiroNome(visita.lead.nomeCompleto) ??
      primeiroNome(visita.lead.nomePreferido) ??
      primeiroNome(visita.lead.nomePerfil) ??
      '',
    produto: produto.nome,
    data,
    hora,
    endereco,
    atendente: qualificacao?.perfilComprador?.rotuloAtendente ?? produto.rotuloAtendente ?? ROTULO_ATENDENTE_PADRAO,
  };
  return Object.fromEntries(variaveis.map((v) => [v, todos[v] ?? '']));
}

/**
 * A mensagem do lead prevaleceu sobre o Turn pendente de um envio de visita (A2): a marca do envio
 * volta a ficar vazia, e o Agendador o calcula de novo na passada seguinte.
 */
export async function desfazerEnvioDeVisita(
  tx: Transacao,
  turn: { visitaId: string | null; trigger: string },
  agora: Date,
): Promise<void> {
  if (!turn.visitaId || !(['confirmacao', 'lembrete', 'verificacao'] as string[]).includes(turn.trigger)) return;
  const visita = await tx.visitas.findUnique({ where: { id: turn.visitaId } });
  if (!visita) return;
  const envio: EnvioVisita =
    turn.trigger === 'verificacao'
      ? visita.dataEnvioVerificacao2
        ? 'verificacao2'
        : 'verificacao1'
      : (turn.trigger as 'confirmacao' | 'lembrete');
  await tx.visitas.update({ where: { id: visita.id }, data: { [MARCA[envio]]: null, updatedAt: agora } });
}
