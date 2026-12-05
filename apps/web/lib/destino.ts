/**
 * Para onde ir depois do login. Só aceita caminho do próprio painel: um valor que o navegador
 * leria como outro site (//exemplo.com, /\exemplo.com, https://...) vira a página inicial.
 */
export function destinoSeguro(de: unknown): string {
  if (typeof de !== 'string') return '/';
  if (!de.startsWith('/') || de.startsWith('//') || de.includes('\\')) return '/';
  // Caracteres de controle (tab, quebra de linha) são removidos pelo navegador antes de ler a URL.
  if (/[\u0000-\u001f\u007f]/.test(de)) return '/';
  if (de === '/login' || de.startsWith('/login?') || de.startsWith('/login/')) return '/';
  return de;
}
