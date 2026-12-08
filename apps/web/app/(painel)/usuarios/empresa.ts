// A empresa que a página está gerindo. Quem é de uma empresa gere a própria. A Thrust escolhe
// qualquer uma pelo endereço (?empresa=), e quem confere se ela pode é o DOMAIN.
import { listarTenants, type SessaoPainel, type TenantNaLista } from '@thrust/domain';
import { ehUuid } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export type Parametros = Promise<{ [chave: string]: string | string[] | undefined }>;

export type EmpresaDaPagina = { tenantId: string; opcoes: { id: string; nome: string }[] };

export async function empresaDaPagina(sessao: SessaoPainel, searchParams: Parametros): Promise<EmpresaDaPagina> {
  if (!sessao.ctx.permissoes.includes('tenants.gerir')) return { tenantId: sessao.ctx.tenantId, opcoes: [] };
  const pedida = (await searchParams).empresa;
  const tenants: TenantNaLista[] = await listarTenants(db(), sessao.ctx);
  const escolhida = typeof pedida === 'string' && ehUuid(pedida) && tenants.some((t) => t.id === pedida);
  return {
    tenantId: escolhida ? (pedida as string) : sessao.ctx.tenantId,
    opcoes: tenants.map((t) => ({ id: t.id, nome: t.nome })),
  };
}
