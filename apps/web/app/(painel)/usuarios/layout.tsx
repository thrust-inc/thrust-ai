import type { ReactNode } from 'react';
import { Abas } from '@/components/painel/navegacao';
import { abasDeUsuarios } from '@/lib/modulos';
import { exigirSessao } from '../../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// Estrutura do módulo de usuários: título e as abas que a pessoa pode usar. Cada aba é uma
// rota, e a página de cada uma confere a sessão e a permissão por conta própria.
export default async function LayoutUsuarios({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl leading-8 font-medium">Usuários</h1>
        <Abas itens={abasDeUsuarios(sessao.ctx.permissoes)} rotulo="Usuários" manter={['cliente']} />
      </header>
      {children}
    </div>
  );
}
