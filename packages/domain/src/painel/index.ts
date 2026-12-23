// Painel da equipe: avisos, listas e CHAT, sempre com o ctx do usuário logado.
export { ErroSemPermissao, exigirPermissao } from './escopo.ts';
export { contarAvisosNaoVistos, marcarAvisosVistos } from './avisos.ts';
export type { AvisosNaoVistos, AlvoDoAviso } from './avisos.ts';
export {
  listarVisitas,
  listarLeadsQualificados,
  listarIndicacoesPendentes,
  precisaDeResultado,
  LIMITE_LISTA_PAINEL,
} from './listas.ts';
export type { EstadoConfirmacao, VisitaNaLista, LeadQualificado, LeadNaLista, IndicacaoPendente } from './listas.ts';
export { listarPendencias, contarComAgente, AVISO_JANELA_MS } from './hoje.ts';
export type { Pendencia, ComAgente } from './hoje.ts';
export { listarLeads, ETAPAS_DO_LEAD } from './leads.ts';
export type { EtapaDoLead, LeadEmAberto } from './leads.ts';
export { registrarResultadoDaEquipe } from './resultado.ts';
export {
  horariosParaVisita,
  marcarVisitaPeloPainel,
  alterarVisitaPeloPainel,
  listarEsperandoHorario,
  resumosDasVisitas,
} from './visita.ts';
export type { ErroMarcarVisita, HorariosParaVisita, EsperandoHorario } from './visita.ts';
export type { ResultadoDaEquipe } from './resultado.ts';
export {
  listarConversas,
  listarTriagem,
  contarTriagem,
  ESTADOS_TRIAGEM,
  CONVERSAS_POR_PAGINA,
  obterConversa,
  arquivoDaMidia,
  pedirBuscaDaMidia,
  assumirConversa,
  devolverAoAgente,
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
export type { LeadDaConversa, DadosDoLead, QualificacaoNoPainel, RespostasNoPainel, VisitaNoPainel } from './lead.ts';
export { descreverPassagem } from './passagem.ts';
export type { PassagemNoPainel } from './passagem.ts';
export {
  indicadoresDoAtendimento,
  numerosDoDia,
  inicioDoDia,
  FUSO_DA_EQUIPE,
  ESPERA_DESTACADA_MS,
} from './indicadores.ts';
export type { IndicadoresDoAtendimento, NumerosDoDia } from './indicadores.ts';
export { listarModelos, obterModelo, salvarRetomadas } from './modelos.ts';
export type { ModeloNaLista, ModeloAberto, ErroRetomadas, ProblemaAoSalvar } from './modelos.ts';
