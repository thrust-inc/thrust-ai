// Modelos de atendimento: a definição por público e o motor que conduz a conversa por ela
// (docs/plan/modelos-de-atendimento.md).
export { lerDefinicaoModelo, lerModelosDeAtendimento, versaoDoModelo, ErroDefinicaoModelo } from './definicao.ts';
export type { DefinicaoModelo, ModeloDeAtendimento, Objetivo, OpcaoObjetivo, Trava } from './definicao.ts';
export { registrarResposta, lerRespostas } from './respostas.ts';
export type { Respostas } from './respostas.ts';
export { calcularAndamento, avaliarRegistro } from './motor.ts';
export type { Andamento, AvaliacaoRegistro } from './motor.ts';
export { andamentoDaConversa } from './conversa.ts';
export type { AndamentoDaConversa } from './conversa.ts';
