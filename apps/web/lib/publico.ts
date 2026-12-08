// Rotas públicas do convite: quem chama não tem sessão. Valem a origem do próprio painel e um
// limite por IP, como no login.

/** O mesmo cabeçalho que o login usa (HEADER_IP do domain), repetido para este arquivo ficar leve. */
const HEADER_IP = 'do-connecting-ip';

/** A requisição saiu de uma página do próprio painel. Sem o cabeçalho Origin, não vale. */
export function origemValida(req: Request, urlBase: string): boolean {
  const origem = req.headers.get('origin');
  if (!origem) return false;
  try {
    return origem === new URL(urlBase).origin;
  } catch {
    return false;
  }
}

export function ipDe(headers: Headers): string {
  return headers.get(HEADER_IP)?.trim() || 'desconhecido';
}
