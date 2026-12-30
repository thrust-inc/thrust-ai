// Modelos de atendimento: a definição por público e o motor que conduz a conversa por ela
// (docs/plan/modelos-de-atendimento.md).
export {
  lerDefinicaoModelo,
  lerModelosDeAtendimento,
  pastaDosModelos,
  resolverDefinicao,
  versaoDoModelo,
  ErroDefinicaoModelo,
} from './definicao.ts';
export type {
  DefinicaoModelo,
  ModeloDeAtendimento,
  Objetivo,
  OpcaoObjetivo,
  Orientacao,
  Passagem,
  Trava,
  ValidadoresDeSaida,
  Agendamento,
  Lembrete,
  MomentoDeLembrete,
  ResumoDaVisitaDefinido,
} from './definicao.ts';
export { montarResumoDaVisita } from './resumo.ts';
export type { ResumoDaVisita } from './resumo.ts';
export { registrarResposta, lerRespostas, lerPassagensFeitas, lerSituacao, informouRenda } from './respostas.ts';
export type { Respostas } from './respostas.ts';
export { calcularAndamento, avaliarRegistro } from './motor.ts';
export type { Andamento, AvaliacaoRegistro, PassagemDevida, Situacao } from './motor.ts';
export { andamentoDaConversa, conferirModelosDosProdutos, duvidasDoProduto, modeloDaConversa } from './conversa.ts';
export type { AndamentoDaConversa, ModelosDeAtendimento } from './conversa.ts';
export {
  registrarRespostaDoLead,
  atendimentoParaAgente,
  ORIENTACAO_REGISTRO,
  OBJETIVOS_DA_CONVERSA_REAL,
} from './registro.ts';
export type { AtendimentoParaAgente, ResultadoRegistro } from './registro.ts';
export {
  montarOpcoes,
  idDaOpcao,
  lerIdDaOpcao,
  lerOpcoesEnviadas,
  registrarCliquesDoTurno,
  LIMITES_INTERATIVA,
} from './interativa.ts';
export type { OpcoesEnviadas } from './interativa.ts';
export { validarTextoDoModelo } from './validadores.ts';
export type { RecusaDoModelo } from './validadores.ts';
export { lerMensagemDeFormulario, citaFormulario, reconhecerFormularioDoTurno } from './formulario.ts';
export type { FormularioLido, FormularioDoTurno } from './formulario.ts';
export { vincularProdutoCitado } from './produto-citado.ts';
