// Resumo da visita para o corretor: o que a conversa já respondeu, nos campos que a definição
// escolhe. Montado das respostas gravadas, sem passar pelo modelo de linguagem.
import type { DefinicaoModelo } from './definicao.ts';

export interface ResumoDaVisita {
  linhas: { rotulo: string; valor: string }[];
  objetivoDaVisita: string;
}

/**
 * Cada campo com o rótulo da opção escolhida ou, na resposta livre, com o que o lead disse. O que
 * não foi respondido fica de fora. Nulo quando a definição não tem resumo da visita.
 */
export function montarResumoDaVisita(
  definicao: DefinicaoModelo,
  respostas: Record<string, string>,
): ResumoDaVisita | null {
  const resumo = definicao.resumoDaVisita;
  if (!resumo) return null;
  const linhas = resumo.campos.flatMap(({ objetivo, rotulo }) => {
    const valor = respostas[objetivo];
    if (valor === undefined) return [];
    const opcao = definicao.objetivos.find((o) => o.chave === objetivo)?.opcoes.find((o) => o.valor === valor);
    return [{ rotulo, valor: opcao?.rotulo ?? valor }];
  });
  return { linhas, objetivoDaVisita: resumo.objetivoDaVisita };
}
