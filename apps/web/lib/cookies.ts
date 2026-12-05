// Nomes do cookie da sessão, repetidos aqui para o proxy não carregar o @thrust/domain inteiro.
// São os de COOKIES_DE_SESSAO do domain: sem prefixo em http (dev) e com __Secure- em https.
export const COOKIES_DE_SESSAO = ['thrust.session_token', '__Secure-thrust.session_token'] as const;
