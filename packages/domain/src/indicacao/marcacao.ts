// Marcação para a equipe indicar outro produto (A37). A busca de outros produtos pelo agente saiu com
// os modelos de atendimento: quem indica é o especialista. Os motivos continuam aqui porque o painel
// ainda mostra as marcações que já existem.
export const MOTIVOS_INDICACAO = Object.freeze(['produto_nao_serve', 'pediu_outro_produto', 'sem_produto'] as const);
export type MotivoIndicacao = (typeof MOTIVOS_INDICACAO)[number];
