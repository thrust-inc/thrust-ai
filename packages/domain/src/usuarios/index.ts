// Módulo de usuários: tenants, papéis, convites por e-mail e gestão de quem acessa o painel.
export type { CodigoErroUsuarios, ErroUsuarios } from './escopo.ts';
export { listarPapeis, criarPapel, alterarPapel, removerPapel, TAMANHO_MAXIMO_NOME_PAPEL } from './papeis.ts';
export type { PapelNaLista, PapeisDoTenant } from './papeis.ts';
export type { EmailSaida, MensagemEmail, ResultadoEmail } from './email.ts';
