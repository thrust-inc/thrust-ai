import { notFound, redirect } from 'next/navigation';
import { abasDeUsuarios } from '@/lib/modulos';
import { exigirSessao } from '../../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// O módulo abre na primeira aba que a pessoa pode usar.
export default async function PaginaUsuarios() {
  const sessao = await exigirSessao();
  const [primeira] = abasDeUsuarios(sessao.ctx.permissoes);
  if (!primeira) notFound();
  redirect(primeira.href);
}
