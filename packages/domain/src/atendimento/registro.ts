// Registro da resposta do lead na conversa conduzida pelo modelo de atendimento. O motor confere,
// o DOMAIN grava e aplica o que a definição declara: o nome do lead, a qualificação e a passagem.
// O que volta é o que o agente precisa para seguir: o próximo objetivo ou a passagem devida.
import { registrarEvento } from '../auditoria/index.ts';
import type { Relogio, Transacao } from '../base/index.ts';
import { concederAcesso, marcarConversaReal, registrarEventoMeta } from '../efeitos/index.ts';
import type { DefinicaoModelo, ModeloDeAtendimento, Objetivo } from './definicao.ts';
import { avaliarRegistro, calcularAndamento, type Andamento } from './motor.ts';
import { lerPassagensFeitas, lerRespostas, registrarResposta } from './respostas.ts';

/** A conversa em que o lead já respondeu tantos objetivos é conversa real, e pode ser retomada. */
export const OBJETIVOS_DA_CONVERSA_REAL = 3;

/** O andamento como o agente o lê, no contexto do turno e na resposta do registro. */
export interface AtendimentoParaAgente {
  /** O que perguntar agora. Vazio = não há pergunta pendente. */
  objetivoDaVez: {
    chave: string;
    dado: string;
    falaExemplo: string | null;
    orientacao: string | null;
    /** Vazio = resposta livre. Com opções, registre o valor de uma delas. */
    opcoes: { valor: string; rotulo: string }[];
  } | null;
  /** O que vem depois, para o agente não adiantar a pergunta. */
  depois: { chave: string; dado: string } | null;
  /** O que o lead já respondeu, como ele leria. */
  respondidos: { chave: string; resposta: string }[];
  /** Objetivos que ainda podem ser registrados se o lead adiantar a resposta. */
  pendentes: { chave: string; dado: string; opcoes: { valor: string; rotulo: string }[] }[];
  /** A conversa deve ir para o especialista agora. */
  passagem: { motivo: string; fala: string | null } | null;
}

const opcoesDe = (o: Objetivo) => o.opcoes.map(({ valor, rotulo }) => ({ valor, rotulo }));

export function atendimentoParaAgente(definicao: DefinicaoModelo, andamento: Andamento): AtendimentoParaAgente {
  const objetivo = (chave: string) => definicao.objetivos.find((o) => o.chave === chave)!;
  const daVez = andamento.objetivoDaVez;
  return {
    objetivoDaVez: daVez
      ? {
          chave: daVez.chave,
          dado: daVez.dado,
          falaExemplo: daVez.falaExemplo,
          orientacao: daVez.orientacao,
          opcoes: opcoesDe(daVez),
        }
      : null,
    depois: andamento.proximo ? { chave: andamento.proximo.chave, dado: andamento.proximo.dado } : null,
    respondidos: andamento.respondidos.map((r) => ({
      chave: r.chave,
      resposta: objetivo(r.chave).opcoes.find((o) => o.valor === r.valor)?.rotulo ?? r.valor,
    })),
    pendentes: andamento.passagem
      ? []
      : andamento.pendentes.map((chave) => ({ chave, dado: objetivo(chave).dado, opcoes: opcoesDe(objetivo(chave)) })),
    passagem: andamento.passagem ? { motivo: andamento.passagem.motivo, fala: andamento.passagem.fala } : null,
  };
}

export const ORIENTACAO_REGISTRO = {
  segue: 'Resposta registrada. Siga para o objetivo da vez, sem repetir o que o lead já respondeu.',
  passagem:
    'Resposta registrada. Esta resposta leva a conversa ao especialista: chame transferirParaHumano agora, com o motivo da passagem, sem fazer outra pergunta e sem dizer ao lead que ele está fora.',
  concluido: 'Resposta registrada. Não há mais objetivo pendente.',
} as const;

export type ResultadoRegistro =
  | { ok: true; atendimento: AtendimentoParaAgente; orientacao: string }
  | { ok: false; codigo: 'parametro_invalido' | 'fora_de_ordem'; orientacao: string };

export async function registrarRespostaDoLead(
  tx: Transacao,
  p: { conversaId: string; leadId: string; produtoId: string; chave: string; valor: string },
  modelo: ModeloDeAtendimento,
  relogio: Relogio,
): Promise<ResultadoRegistro> {
  const { definicao } = modelo;
  const antes = await lerRespostas(tx, p.conversaId);
  const avaliacao = avaliarRegistro(definicao, antes, { chave: p.chave, valor: p.valor });
  if (!avaliacao.ok) {
    if (avaliacao.motivo === 'travado') {
      return {
        ok: false,
        codigo: 'fora_de_ordem',
        orientacao: `Não registrado: "${p.chave}" só depois de ${avaliacao.faltam.join(', ')}. Siga o objetivo da vez.`,
      };
    }
    const orientacao =
      avaliacao.motivo === 'objetivo_desconhecido'
        ? `Não registrado: "${p.chave}" não é um objetivo. Use ${avaliacao.objetivos.join(', ')}.`
        : avaliacao.motivo === 'opcao_invalida'
          ? `Não registrado: em "${p.chave}", o valor é um destes: ${avaliacao.opcoes.join(', ')}. Se o lead não escolheu nenhum, pergunte de novo.`
          : `Não registrado: a resposta de "${p.chave}" veio vazia.`;
    return { ok: false, codigo: 'parametro_invalido', orientacao };
  }

  await registrarResposta(tx, { conversaId: p.conversaId, chave: p.chave, valor: avaliacao.valor }, relogio);
  const agora = relogio.agora();
  const objetivo = definicao.objetivos.find((o) => o.chave === p.chave)!;
  if (objetivo.papel === 'nome') {
    await tx.leads.update({ where: { id: p.leadId }, data: { nomePreferido: avaliacao.valor, updatedAt: agora } });
  }

  const feitas = await lerPassagensFeitas(tx, p.conversaId);
  const andamento = calcularAndamento(definicao, { ...antes, [p.chave]: avaliacao.valor }, feitas);
  await aplicarQualificacao(tx, p, andamento.qualificado, relogio);
  if (andamento.respondidos.length >= OBJETIVOS_DA_CONVERSA_REAL) {
    const conversa = await tx.conversas.findUniqueOrThrow({
      where: { id: p.conversaId },
      select: { conversaReal: true, dataConversaReal: true },
    });
    if (!conversa.conversaReal || !conversa.dataConversaReal) await marcarConversaReal(tx, p.conversaId, relogio);
  }
  return {
    ok: true,
    atendimento: atendimentoParaAgente(definicao, andamento),
    orientacao: andamento.passagem
      ? ORIENTACAO_REGISTRO.passagem
      : andamento.objetivoDaVez
        ? ORIENTACAO_REGISTRO.segue
        : ORIENTACAO_REGISTRO.concluido,
  };
}

/**
 * A qualificação segue a regra da definição: qualificado quando ela diz, em andamento no resto. O
 * motor não desqualifica ninguém, e não mexe na qualificação que a equipe fez à mão.
 */
async function aplicarQualificacao(
  tx: Transacao,
  p: { conversaId: string; leadId: string; produtoId: string },
  qualificado: boolean,
  relogio: Relogio,
): Promise<void> {
  const agora = relogio.agora();
  const chave = { leadId_produtoId: { leadId: p.leadId, produtoId: p.produtoId } };
  const atual = await tx.qualificacoes.upsert({
    where: chave,
    create: { leadId: p.leadId, produtoId: p.produtoId, createdAt: agora, updatedAt: agora },
    update: {},
  });
  if (atual.origem === 'manual') return;
  const status = qualificado ? 'qualificado' : 'em_andamento';
  if (atual.status === status) return;
  await tx.qualificacoes.update({
    where: { id: atual.id },
    data: { status, motivoDesqualificacao: null, updatedAt: agora },
  });
  await registrarEvento(
    tx,
    {
      tipo: 'qualificacao_status',
      entidade: 'Qualificacoes',
      entidadeId: atual.id,
      ator: 'agente',
      dados: { de: atual.status, para: status, regra: 'modelo_de_atendimento' },
    },
    relogio,
  );
  if (status === 'qualificado') {
    await concederAcesso(tx, { leadId: p.leadId, produtoId: p.produtoId, motivo: 'qualificado' }, relogio);
    await registrarEventoMeta(tx, p.conversaId, 'qualificacao', relogio);
  }
}
