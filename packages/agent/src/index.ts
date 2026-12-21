// Pacote agent: runtime do agente, prompt, tools e modelos (OpenAI e o falso dos testes).
export { rodarAgente, MAX_PASSOS } from './runtime.ts';
export type { DependenciasAgente, FimAgente } from './runtime.ts';
export { modeloRoteirizado } from './falso.ts';
export type { ModeloRoteirizado, PassoRoteiro } from './falso.ts';
export { passarPeloPortao, PRAZO_VERIFICADOR_MS } from './portao.ts';
export type { LeituraDoVerificador, PedidoVerificador, UsoVerificador, Verificador } from './portao.ts';
export { criarVerificadorOpenAI, INSTRUCAO_VERIFICADOR } from './openai-verificador.ts';
export { criarModeloOpenAI } from './openai.ts';
export type { ConfigOpenAI } from './openai.ts';
export type { Modelo, PedidoModelo, RespostaModelo, ChamadaTool, DefinicaoTool, ItemEntrada, Uso } from './modelo.ts';
export {
  PROMPT_VERSION,
  INSTRUCOES,
  INSTRUCOES_ATENDIMENTO,
  instrucoesDoAtendimento,
  itemContexto,
  lerNucleo,
  textoDaDefinicao,
  versaoDoAtendimento,
  versaoDoNucleo,
} from './prompt.ts';
export { TOOLS, DEFINICOES_TOOLS, definicoesDasTools } from './tools.ts';
export { lerMidiasDoTurno, moderarTurno, chaveDaMidiaRecebida, extensaoDoMime, tipoDoMime } from './entrada.ts';
export type { ServicosDeEntrada, Armazenamento } from './entrada.ts';
export { criarLeitorDeMidiaOpenAI, MODELO_MODERACAO, INSTRUCAO_VISAO } from './openai-midia.ts';
export type { ConfigMidiaOpenAI } from './openai-midia.ts';
