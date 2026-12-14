// Portão de triagem (A46): duas perguntas fixas antes do agente.
export { ehMensagemVazia, lerNomePorRegra, nomeConferido, nomeDoPerfil } from './regras.ts';
export { decidirPortao, TENTATIVAS_DO_PORTAO } from './decidir.ts';
export type { DecisaoPortao, EstadoPortao, LeituraPortao } from './decidir.ts';
