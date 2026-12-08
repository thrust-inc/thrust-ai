// O que cada pessoa vê na navegação do painel. Esconder o item é só conveniência: quem decide
// o acesso é o DOMAIN, em cada função.

export type Modulo = { href: string; rotulo: string; chave: 'atendimento' | 'usuarios'; aviso?: 'total' };

const GESTAO = ['usuarios.gerir', 'papeis.gerir', 'tenants.gerir'];

export function modulosVisiveis(permissoes: readonly string[]): Modulo[] {
  const modulos: Modulo[] = [{ href: '/atendimento', rotulo: 'Atendimento', chave: 'atendimento', aviso: 'total' }];
  if (GESTAO.some((p) => permissoes.includes(p))) {
    modulos.push({ href: '/usuarios', rotulo: 'Usuários', chave: 'usuarios' });
  }
  return modulos;
}

export type AbaDeUsuarios = { href: string; rotulo: string };

export function abasDeUsuarios(permissoes: readonly string[]): AbaDeUsuarios[] {
  const abas: AbaDeUsuarios[] = [];
  if (permissoes.includes('usuarios.gerir')) abas.push({ href: '/usuarios/pessoas', rotulo: 'Pessoas' });
  if (permissoes.includes('papeis.gerir')) abas.push({ href: '/usuarios/papeis', rotulo: 'Papéis' });
  if (permissoes.includes('tenants.gerir')) abas.push({ href: '/usuarios/empresas', rotulo: 'Empresas' });
  return abas;
}
