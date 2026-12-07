// Painel da equipe: avisos, listas e CHAT, sempre com o ctx do usuário logado.
export { ErroSemPermissao } from './escopo.ts';
export { contarAvisosNaoVistos, marcarAvisosVistos } from './avisos.ts';
export type { AvisosNaoVistos, AlvoDoAviso } from './avisos.ts';
export { listarVisitas, listarLeadsQualificados, LIMITE_LISTA_PAINEL } from './listas.ts';
export type { VisitaNaLista, LeadQualificado, LeadNaLista } from './listas.ts';
export { listarConversas, obterConversa, assumirConversa, devolverAoAgente, responderComoHumano } from './chat.ts';
export type { ConversaNaLista, ConversaAberta, MensagemDoChat, ErroChat } from './chat.ts';
