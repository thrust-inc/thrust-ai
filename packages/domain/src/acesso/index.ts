export { criarAcesso, CAMINHO_BASE_ACESSO, COOKIES_DE_SESSAO, HEADER_IP } from './acesso.ts';
export type { Acesso, ConfigAcesso, SessaoPainel } from './acesso.ts';
export { resolverCtxUsuario, ErroSemVinculo, ErroVinculoAmbiguo } from './ctx.ts';
export {
  semearAdmin,
  definirSenha,
  validarSenha,
  normalizarEmail,
  gerarHashDaSenha,
  gravarCredencial,
  encerrarSessoes,
  ErroSenhaInvalida,
  ErroUsuarioNaoEncontrado,
  TAMANHO_MINIMO_SENHA,
} from './usuarios.ts';
export type { NovoAdmin, AdminSemeado } from './usuarios.ts';
export {
  PERMISSOES,
  PERMISSOES_DE_TENANT,
  PERMISSOES_DE_PLATAFORMA,
  PAPEL_ADMIN_THRUST,
  permissoesDoTipo,
  permissoesEfetivas,
} from './permissoes.ts';
export type { Permissao, TipoDeTenant } from './permissoes.ts';
export { consumirLimite } from './limite.ts';
export type { Limite, ResultadoLimite } from './limite.ts';
