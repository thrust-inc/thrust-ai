// Motor do modelo de atendimento: da definição e do que a conversa já respondeu, diz qual é o
// objetivo da vez, o que falta e quais ferramentas cabem agora. Função pura e sem público: não cita
// nenhum modelo. A ordem da conversa é garantida aqui, pelas ferramentas liberadas e pela recusa do
// registro travado, e não pela análise do texto do agente.
import type { NomeTool } from '../visitas/index.ts';
import type { DefinicaoModelo, Objetivo } from './definicao.ts';
import type { Respostas } from './respostas.ts';

export interface Andamento {
  /** O primeiro objetivo pendente, na ordem da definição. Vazio = tudo respondido. */
  objetivoDaVez: Objetivo | null;
  /** O que vem depois do objetivo da vez. */
  proximo: Objetivo | null;
  /** Chaves pendentes, na ordem da definição. */
  pendentes: string[];
  /** O que já foi respondido, na ordem da definição. Resposta de chave que saiu da definição não entra. */
  respondidos: { chave: string; valor: string }[];
  /**
   * As ferramentas da definição, menos as que uma trava ainda segura. Com passagem, só o que serve
   * para passar a conversa.
   */
  ferramentas: NomeTool[];
  /**
   * A conversa deve ir para o especialista: uma resposta levou a isso ou a definição manda passar
   * quando tudo está respondido. Com ela, não há objetivo da vez.
   */
  passagem: PassagemDevida | null;
  /** O lead respondeu os objetivos da qualificação e nenhuma resposta levou ao especialista. */
  qualificado: boolean;
}

export interface PassagemDevida {
  motivo: string;
  origem: 'resposta' | 'conclusao';
  /** O objetivo cuja resposta levou à passagem. */
  objetivo: string | null;
  /** Exemplo de tom para a mensagem da passagem. */
  fala: string | null;
}

/** O que continua disponível quando a conversa deve ir para o especialista. */
const FERRAMENTAS_DA_PASSAGEM: readonly NomeTool[] = ['transferirParaHumano', 'encerrarConversa'];

/**
 * A resposta gravada vale para o objetivo: existe e, quando ele tem opções, é uma delas. A resposta
 * de uma opção que saiu da definição deixa de valer, e o objetivo volta a ficar pendente.
 */
function respondido(objetivo: Objetivo, respostas: Respostas): boolean {
  const valor = respostas[objetivo.chave];
  if (valor === undefined) return false;
  return !objetivo.opcoes.length || objetivo.aceitaOutraResposta || objetivo.opcoes.some((o) => o.valor === valor);
}

/** O que, além das respostas, muda o andamento de uma conversa. */
export interface Situacao {
  /**
   * Motivos pelos quais a conversa já foi para o especialista. A passagem que já aconteceu não é
   * devida de novo: quando a equipe devolve a conversa, o agente segue o roteiro.
   */
  passagensFeitas?: readonly string[];
  /**
   * A conversa tem visita que não foi cancelada. Com ela o roteiro está suspenso: não há objetivo
   * da vez nem passagem devida, mesmo com objetivos sem resposta, e as ferramentas da definição
   * valem todas. O agente responde, lembra da visita e cuida do que vem depois dela.
   */
  comVisita?: boolean;
}

export function calcularAndamento(
  definicao: DefinicaoModelo,
  respostas: Respostas,
  situacao: Situacao = {},
): Andamento {
  const { passagensFeitas = [], comVisita = false } = situacao;
  const feitos = new Set(definicao.objetivos.filter((o) => respondido(o, respostas)).map((o) => o.chave));
  const pendentes = definicao.objetivos.filter((o) => !feitos.has(o.chave));
  const travadas = new Set(
    definicao.travas.flatMap((t) =>
      t.alvo === 'ferramenta' && !t.depoisDe.every((chave) => feitos.has(chave)) ? [t.ferramenta] : [],
    ),
  );
  const falaDe = (motivo: string) => definicao.passagens.find((p) => p.motivo === motivo)?.fala ?? null;
  let porResposta: PassagemDevida | null = null;
  // Alguma resposta leva ao especialista, tenha a passagem acontecido ou não: esse lead não qualifica.
  let respostaLevaAoEspecialista = false;
  for (const o of definicao.objetivos) {
    if (!feitos.has(o.chave)) continue;
    const motivo = o.opcoes.find((x) => x.valor === respostas[o.chave])?.passagem;
    if (!motivo) continue;
    respostaLevaAoEspecialista = true;
    if (!porResposta && !passagensFeitas.includes(motivo)) {
      porResposta = { motivo, origem: 'resposta', objetivo: o.chave, fala: falaDe(motivo) };
    }
  }
  const aoConcluir = definicao.aoConcluir;
  const passagem: PassagemDevida | null =
    porResposta ??
    (!pendentes.length && aoConcluir && !passagensFeitas.includes(aoConcluir)
      ? { motivo: aoConcluir, origem: 'conclusao', objetivo: null, fala: falaDe(aoConcluir) }
      : null);
  const respondidos = definicao.objetivos
    .filter((o) => feitos.has(o.chave))
    .map((o) => ({ chave: o.chave, valor: respostas[o.chave]! }));
  const qualificado =
    !respostaLevaAoEspecialista &&
    definicao.qualificacao.length > 0 &&
    definicao.qualificacao.every((chave) => feitos.has(chave));
  if (comVisita) {
    return {
      objetivoDaVez: null,
      proximo: null,
      pendentes: [],
      respondidos,
      ferramentas: [...definicao.ferramentas],
      passagem: null,
      qualificado,
    };
  }
  const liberadas = definicao.ferramentas.filter((f) => !travadas.has(f));
  return {
    objetivoDaVez: passagem ? null : (pendentes[0] ?? null),
    proximo: passagem ? null : (pendentes[1] ?? null),
    pendentes: pendentes.map((o) => o.chave),
    respondidos,
    ferramentas: passagem ? liberadas.filter((f) => FERRAMENTAS_DA_PASSAGEM.includes(f)) : liberadas,
    passagem,
    qualificado,
  };
}

export type AvaliacaoRegistro =
  | { ok: true; valor: string }
  | { ok: false; motivo: 'objetivo_desconhecido'; objetivos: string[] }
  | { ok: false; motivo: 'opcao_invalida'; opcoes: string[] }
  | { ok: false; motivo: 'resposta_vazia' }
  | { ok: false; motivo: 'travado'; faltam: string[] };

/**
 * Confere uma resposta antes de gravar. Qualquer objetivo pode ser registrado fora da vez, que é
 * como o lead adianta uma resposta; só o objetivo travado espera os que a trava exige.
 */
export function avaliarRegistro(
  definicao: DefinicaoModelo,
  respostas: Respostas,
  registro: { chave: string; valor: string },
): AvaliacaoRegistro {
  const objetivo = definicao.objetivos.find((o) => o.chave === registro.chave);
  if (!objetivo) {
    return { ok: false, motivo: 'objetivo_desconhecido', objetivos: definicao.objetivos.map((o) => o.chave) };
  }
  const valor = registro.valor.trim();
  if (!valor) return { ok: false, motivo: 'resposta_vazia' };
  if (objetivo.opcoes.length && !objetivo.aceitaOutraResposta && !objetivo.opcoes.some((o) => o.valor === valor)) {
    return { ok: false, motivo: 'opcao_invalida', opcoes: objetivo.opcoes.map((o) => o.valor) };
  }
  const feitos = new Set(definicao.objetivos.filter((o) => respondido(o, respostas)).map((o) => o.chave));
  const faltam = [
    ...new Set(
      definicao.travas.flatMap((t) =>
        t.alvo === 'objetivo' && t.objetivo === objetivo.chave ? t.depoisDe.filter((chave) => !feitos.has(chave)) : [],
      ),
    ),
  ];
  if (faltam.length) return { ok: false, motivo: 'travado', faltam };
  return { ok: true, valor };
}
