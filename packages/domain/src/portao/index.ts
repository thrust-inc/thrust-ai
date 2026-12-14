// Portão de triagem (A46): duas perguntas fixas antes do agente.
export { ehMensagemVazia, lerNomePorRegra, nomeConferido, nomeDoPerfil } from './regras.ts';
export { decidirPortao, TENTATIVAS_DO_PORTAO } from './decidir.ts';
export type { DecisaoPortao, EstadoPortao, LeituraPortao } from './decidir.ts';
export { lerPortao, aplicarPortao, estaNoPortao, somarUsoPortao, aberturaDoPortao } from './portao.ts';
export type { ConsultaPortao, FimDoPortao, PedidoPortao } from './portao.ts';
export { TEXTOS_PORTAO } from './textos.ts';
