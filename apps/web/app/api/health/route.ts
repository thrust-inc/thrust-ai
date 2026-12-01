import { verificarBanco } from '@thrust/domain';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const banco = await verificarBanco(db());
  return Response.json({ ok: banco, banco }, { status: banco ? 200 : 503 });
}
