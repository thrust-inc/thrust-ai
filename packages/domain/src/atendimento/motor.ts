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
  /** As ferramentas da definição, menos as que uma trava ainda segura. */
  ferramentas: NomeTool[];
}

/**
 * A resposta gravada vale para o objetivo: existe e, quando ele tem opções, é uma delas. A resposta
 * de uma opção que saiu da definição deixa de valer, e o objetivo volta a ficar pendente.
 */
function respondido(objetivo: Objetivo, respostas: Respostas): boolean {
  const valor = respostas[objetivo.chave];
  if (valor === undefined) return false;
  return !objetivo.opcoes.length || objetivo.opcoes.some((o) => o.valor === valor);
}

export function calcularAndamento(definicao: DefinicaoModelo, respostas: Respostas): Andamento {
  const feitos = new Set(definicao.objetivos.filter((o) => respondido(o, respostas)).map((o) => o.chave));
  const pendentes = definicao.objetivos.filter((o) => !feitos.has(o.chave));
  const travadas = new Set(
    definicao.travas.flatMap((t) =>
      t.alvo === 'ferramenta' && !t.depoisDe.every((chave) => feitos.has(chave)) ? [t.ferramenta] : [],
    ),
  );
  return {
    objetivoDaVez: pendentes[0] ?? null,
    proximo: pendentes[1] ?? null,
    pendentes: pendentes.map((o) => o.chave),
    respondidos: definicao.objetivos
      .filter((o) => feitos.has(o.chave))
      .map((o) => ({ chave: o.chave, valor: respostas[o.chave]! })),
    ferramentas: definicao.ferramentas.filter((f) => !travadas.has(f)),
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
  if (objetivo.opcoes.length && !objetivo.opcoes.some((o) => o.valor === valor)) {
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
