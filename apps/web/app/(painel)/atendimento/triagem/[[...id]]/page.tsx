import { redirect } from 'next/navigation';
import { ehUuid } from '../../../../../lib/api.ts';
import { exigirSessao } from '../../../../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// A Triagem já foi uma aba. Quem guardou o endereço dela cai no grupo, na aba Conversas.
export default async function AntigaTriagem({ params }: { params: Promise<{ id?: string[] }> }) {
  await exigirSessao();
  const id = (await params).id?.[0];
  redirect(`/atendimento/conversas${id && ehUuid(id) ? `/${id}` : ''}?triagem=1`);
}
