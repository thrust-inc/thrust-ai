// Painel da equipe: avisos, listas e CHAT, sempre com o ctx do usuário logado.
export { ErroSemPermissao, exigirPermissao } from './escopo.ts';
export { contarAvisosNaoVistos, marcarAvisosVistos } from './avisos.ts';
export type { AvisosNaoVistos, AlvoDoAviso } from './avisos.ts';
export { listarVisitas, listarLeadsQualificados, listarIndicacoesPendentes, LIMITE_LISTA_PAINEL } from './listas.ts';
export type { VisitaNaLista, LeadQualificado, LeadNaLista, IndicacaoPendente } from './listas.ts';
export {
  listarConversas,
  listarTriagem,
  CONVERSAS_POR_PAGINA,
  obterConversa,
  arquivoDaMidia,
  pedirBuscaDaMidia,
  assumirConversa,
  devolverAoAgente,
  liberarParaAgente,
  enviarParaTriagem,
  responderComoHumano,
} from './chat.ts';
export type {
  EstadoTriagem,
  PaginaDaTriagem,
  ConversaNaLista,
  ConversaAberta,
  MensagemDoChat,
  MidiaDoChat,
  ErroChat,
} from './chat.ts';
export { obterLeadDaConversa } from './lead.ts';
export type { LeadDaConversa, DadosDoLead, QualificacaoNoPainel, VisitaNoPainel } from './lead.ts';
export { indicadoresDoAtendimento, inicioDoDia, FUSO_DA_EQUIPE, ESPERA_DESTACADA_MS } from './indicadores.ts';
export type { IndicadoresDoAtendimento } from './indicadores.ts';
