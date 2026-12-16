import { exigirSessao } from '../../../../lib/sessao.ts';
import { SemConversa } from './chat.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Conversas — Thrust' };

export default async function PaginaConversas() {
  await exigirSessao();
  return <SemConversa aba="conversas" />;
}
