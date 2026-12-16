import { exigirSessao } from '../../../../lib/sessao.ts';
import { SemConversa } from '../conversas/chat.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Triagem — Thrust' };

export default async function PaginaTriagem() {
  await exigirSessao();
  return <SemConversa aba="triagem" />;
}
