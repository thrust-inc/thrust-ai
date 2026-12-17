import type { ReactNode } from 'react';
import { BarraLateral } from '@/components/painel/barra-lateral';
import { Toaster } from '@/components/ui/sonner';
import { exigirSessao } from '../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// O layout mostra quem está logado, mas não é ele que protege as páginas: cada página chama
// exigirSessao(), porque o layout não roda de novo a cada navegação.
export default async function LayoutPainel({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <BarraLateral nome={sessao.nome} email={sessao.email} permissoes={[...sessao.ctx.permissoes]} />
      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[100rem] px-4 py-6 md:px-10 md:py-7">{children}</div>
      </div>
      <Toaster />
    </div>
  );
}
