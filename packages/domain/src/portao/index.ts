// O que sobrou do portão de triagem (A46). O portão saiu com os modelos de atendimento: as duas
// perguntas fixas viraram os primeiros objetivos da definição, feitos pelo agente. As colunas dele
// continuam em Conversas, e o painel ainda as lê na Triagem, até a etapa do painel e dos indicadores.
import type { MotivoAberturaPortao } from '../generated/prisma/enums.ts';

/** Vezes sem resposta em que o portão parava de falar: o painel ainda classifica as conversas antigas por ela. */
export const TENTATIVAS_DO_PORTAO = 2;

/** O que o painel grava quando a equipe tira do portão uma conversa antiga que parou nele. */
export const aberturaDoPortao = (motivo: MotivoAberturaPortao, agora: Date) => ({
  etapaPortao: 'aberto' as const,
  tentativasPortao: 0,
  motivoAberturaPortao: motivo,
  dataAberturaPortao: agora,
});
