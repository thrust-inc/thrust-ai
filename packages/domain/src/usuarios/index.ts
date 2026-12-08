// Módulo de usuários: tenants, papéis, convites por e-mail e gestão de quem acessa o painel.
export type { CodigoErroUsuarios, ErroUsuarios } from './escopo.ts';
export { listarPapeis, criarPapel, alterarPapel, removerPapel, TAMANHO_MAXIMO_NOME_PAPEL } from './papeis.ts';
export type { PapelNaLista, PapeisDoTenant } from './papeis.ts';
export type { EmailSaida, MensagemEmail, ResultadoEmail } from './email.ts';
export {
  convidarUsuario,
  reenviarConvite,
  revogarConvite,
  TASK_ENVIAR_CONVITE,
  VALIDADE_DO_CONVITE_MS,
  MAXIMO_DE_ENVIOS,
  TAMANHO_MAXIMO_NOME_PESSOA,
} from './convites.ts';
export { montarEmailConvite } from './email.ts';
export type { DadosDoConvite } from './email.ts';
export { enviarConvite, ErroEnvioPassageiro } from './envio.ts';
export type { ResultadoEnvioConvite, DepsEnvioConvite } from './envio.ts';
export { consultarConvite, aceitarConvite } from './aceite.ts';
export type { ConviteAberto, ErroAceite } from './aceite.ts';
export { listarUsuarios, alterarPapelDoUsuario, removerUsuario } from './gestao.ts';
export type { UsuarioNaLista, ConviteNaLista, UsuariosDoTenant } from './gestao.ts';
export {
  listarTenants,
  criarTenant,
  TIPOS_DE_CLIENTE,
  TAMANHO_MAXIMO_NOME_TENANT,
  PAPEL_ADMINISTRADOR,
} from './tenants.ts';
export type { TenantNaLista, NovoTenant, TipoDeCliente } from './tenants.ts';
