// Agendador, retomadas de conversa parada (docs/plan/modelos-de-atendimento.md, "Retomadas"). A
// lista é do modelo de atendimento do produto da conversa e fica no banco: muda pelo painel, sem
// deploy. Cada retomada sai no prazo dela, contado da última mensagem do lead. Com a janela de 24 h
// aberta, vira um Turn, e o agente escreve a partir do histórico e da orientação; com a janela
// fechada, sai o template ligado a ela. Depois da última, o follow-up é da equipe.
// Recebe retomada a conversa ativa em que o lead já respondeu três objetivos, sem opt-out, sem
// visita marcada e que nunca foi passada à equipe. Nada sai das 22h às 8h.
import { CTX_SISTEMA, type Cliente, type Db, type Relogio, type Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { enfileirarTurno } from '../entrada/index.ts';
import { travarConversa } from '../fila/index.ts';
import { enfileirarEnvio, JANELA_MS, validarEnvio } from '../saida/index.ts';
import { formatarNoFuso } from '../visitas/index.ts';
import { IDIOMA_TEMPLATES, renderizarTemplate, variaveisDoCorpo } from './templates.ts';

/** Silêncio das retomadas, em hora local do produto: das 22h às 8h. */
export const SILENCIO = { inicio: 22, fim: 8 } as const;
const FUSO_PADRAO = 'America/Sao_Paulo';
const MINUTO_MS = 60_000;
/** Acima deste prazo a retomada sempre cai fora da janela do WhatsApp, e só sai por template. */
export const PRAZO_SEM_TEMPLATE_MIN = JANELA_MS / MINUTO_MS;
/**
 * A retomada vale do prazo dela até o prazo da seguinte; a última, por este tempo depois do prazo.
 * Passada a validade, ela é contada sem sair: a conversa antiga não recebe a lista inteira de uma
 * vez depois de uma parada, nem a retomada nova que alguém acrescentou à lista.
 */
export const VALIDADE_DA_ULTIMA_MIN = 24 * 60;
/** O que o template de retomada pode trazer. O nome é só o que o lead deu na conversa. */
const VARIAVEIS_DA_RETOMADA = ['nome', 'produto'];

export function emSilencio(agora: Date, fuso: string): boolean {
  const hora = Number(formatarNoFuso(agora, fuso).hora.slice(0, 2));
  return hora >= SILENCIO.inicio || hora < SILENCIO.fim;
}

export interface Retomada {
  prazoMinutos: number;
  /** O nome do template na conta do WhatsApp. */
  template: string | null;
  orientacao: string | null;
}

export type ProblemaDaRetomada = {
  /** A posição na lista, a partir de 1. */
  ordem: number;
  problema: 'prazo_invalido' | 'prazo_fora_de_ordem' | 'template_obrigatorio';
};

/**
 * As regras da lista: prazo inteiro e positivo, cada um maior que o anterior, e template em toda
 * retomada com prazo acima de 24 horas. Vazio = a lista vale.
 */
export function validarRetomadas(lista: readonly Retomada[]): ProblemaDaRetomada[] {
  const problemas: ProblemaDaRetomada[] = [];
  let anterior = 0;
  lista.forEach((r, i) => {
    const ordem = i + 1;
    if (!Number.isInteger(r.prazoMinutos) || r.prazoMinutos <= 0) {
      problemas.push({ ordem, problema: 'prazo_invalido' });
      return;
    }
    if (r.prazoMinutos <= anterior) problemas.push({ ordem, problema: 'prazo_fora_de_ordem' });
    else if (r.prazoMinutos > PRAZO_SEM_TEMPLATE_MIN && !r.template?.trim()) {
      problemas.push({ ordem, problema: 'template_obrigatorio' });
    }
    anterior = Math.max(anterior, r.prazoMinutos);
  });
  return problemas;
}

/** As retomadas de um modelo de atendimento, na ordem em que saem. */
export async function lerRetomadas(db: Cliente | Transacao, modelo: string): Promise<Retomada[]> {
  return db.retomadas.findMany({
    where: { modelo },
    orderBy: { ordem: 'asc' },
    select: { prazoMinutos: true, template: true, orientacao: true },
  });
}

export async function agendarRetomadas(db: Db, relogio: Relogio): Promise<void> {
  const cliente = db.cliente(CTX_SISTEMA);
  // Além do maior prazo mais a validade da última, nenhuma retomada de nenhum modelo vale mais.
  const maior = (await cliente.retomadas.aggregate({ _max: { prazoMinutos: true } }))._max.prazoMinutos;
  if (maior === null) return;
  const limite = new Date(relogio.agora().getTime() - (maior + VALIDADE_DA_ULTIMA_MIN) * MINUTO_MS);
  const candidatas = await cliente.conversas.findMany({
    where: {
      status: 'ativa',
      dataOptOut: null,
      dataPedidoOptOut: null,
      conversaReal: true,
      dataPrimeiraPassagem: null,
      dataUltimaEntrada: { gt: limite },
    },
    select: { id: true },
  });
  for (const c of candidatas) {
    await cliente.$transaction((tx) => retomar(tx, c.id, relogio));
  }
}

/** Até quantos minutos de conversa parada a retomada desta posição ainda sai. */
function fimDaValidade(retomadas: readonly Retomada[], posicao: number): number {
  const seguinte = retomadas[posicao + 1];
  return seguinte ? seguinte.prazoMinutos : retomadas[posicao]!.prazoMinutos + VALIDADE_DA_ULTIMA_MIN;
}

async function retomar(tx: Transacao, conversaId: string, relogio: Relogio): Promise<void> {
  const agora = relogio.agora();
  await travarConversa(tx, conversaId);
  const conversa = await tx.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    include: {
      lead: { select: { nomePreferido: true } },
      produtoAtivo: { select: { id: true, nome: true, fusoHorario: true, modeloAtendimento: true } },
      atribuicaoAtiva: {
        select: {
          anuncio: {
            select: { produto: { select: { id: true, nome: true, fusoHorario: true, modeloAtendimento: true } } },
          },
        },
      },
    },
  });
  if (conversa.status !== 'ativa' || !conversa.conversaReal || conversa.dataPrimeiraPassagem) return;
  if (conversa.dataOptOut || conversa.dataPedidoOptOut || !conversa.dataUltimaEntrada) return;
  const produto = conversa.produtoAtivo ?? conversa.atribuicaoAtiva?.anuncio.produto;
  if (!produto?.modeloAtendimento) return;
  const retomadas = await lerRetomadas(tx, produto.modeloAtendimento);
  const parada = (agora.getTime() - conversa.dataUltimaEntrada.getTime()) / MINUTO_MS;
  // As que já perderam a validade são contadas sem sair.
  let vencidas = conversa.nudgesEnviados;
  while (retomadas[vencidas] && parada >= fimDaValidade(retomadas, vencidas)) vencidas++;
  if (vencidas !== conversa.nudgesEnviados) {
    await tx.conversas.update({ where: { id: conversaId }, data: { nudgesEnviados: vencidas, updatedAt: agora } });
  }
  const ordem = vencidas + 1;
  const retomada = retomadas[ordem - 1];
  if (!retomada || parada < retomada.prazoMinutos) return;
  // A retomada que vence no silêncio espera as 8h.
  if (emSilencio(agora, produto.fusoHorario ?? FUSO_PADRAO)) return;

  // Lead desqualificado em tudo o que foi avaliado não recebe retomada (A12).
  const qualificacoes = await tx.qualificacoes.findMany({
    where: { leadId: conversa.leadId },
    select: { status: true },
  });
  if (qualificacoes.length > 0 && qualificacoes.every((q) => q.status === 'desqualificado')) return;
  // Com visita marcada, quem fala com o lead são os lembretes da visita.
  const visita = await tx.visitas.findFirst({
    where: { leadId: conversa.leadId, produtoId: produto.id, status: 'agendada' },
    select: { id: true },
  });
  if (visita) return;
  // Com outro Turn pendente ou rodando, a retomada espera e não conta (A2).
  const emCurso = await tx.turns.findFirst({
    where: { conversaId, status: { in: ['pendente', 'rodando'] } },
    select: { id: true },
  });
  if (emCurso) return;

  const contar = () =>
    tx.conversas.update({
      where: { id: conversaId },
      data: { nudgesEnviados: ordem, dataUltimoNudge: agora, updatedAt: agora },
    });
  /** A retomada não sai, e a lista segue: o motivo fica em Eventos, para a equipe. */
  const pular = async (motivo: string, extra: Record<string, string> = {}) => {
    await contar();
    await registrarEvento(
      tx,
      {
        tipo: 'retomada_pulada',
        entidade: 'Conversas',
        entidadeId: conversaId,
        ator: 'sistema',
        dados: { ordem, motivo, ...extra },
      },
      relogio,
    );
  };

  if (validarEnvio(conversa, 'thrust', agora).ok) {
    await tx.turns.create({
      data: { conversaId, trigger: 'nudge', status: 'pendente', runAt: agora, createdAt: agora, updatedAt: agora },
    });
    await contar();
    await enfileirarTurno(tx, conversaId, agora);
    return;
  }

  // Janela fechada: só o template sai.
  if (!retomada.template) return pular('janela_fechada_sem_template');
  const nome = conversa.lead.nomePreferido?.trim().split(/\s+/)[0];
  if (!nome) return pular('sem_nome');
  const template = await tx.templates.findFirst({
    where: {
      waAccountId: conversa.waAccountId,
      nome: retomada.template,
      idioma: IDIOMA_TEMPLATES,
      statusAprovacao: 'aprovado',
      corpo: { not: null },
    },
    select: { id: true, corpo: true },
  });
  const variaveis = template ? variaveisDoCorpo(template.corpo!) : [];
  if (!template || variaveis.some((v) => !VARIAVEIS_DA_RETOMADA.includes(v))) {
    return pular('sem_template', { template: retomada.template });
  }
  const todos: Record<string, string> = { nome, produto: produto.nome };
  const parametros = Object.fromEntries(variaveis.map((v) => [v, todos[v]!]));
  const mensagem = await tx.mensagens.create({
    data: {
      conversaId,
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
  await contar();
  await enfileirarEnvio(tx, mensagem.id);
}
