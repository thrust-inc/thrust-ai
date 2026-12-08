// Empresas (tenants) do painel: só a Thrust cria. A empresa nasce com o papel Administrador e
// o convite da primeira pessoa.
import { criarTenant, relogioDoSistema } from '@thrust/domain';
import { comSessaoEOrigem, respostaDeUsuarios, texto } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return comSessaoEOrigem(req, async (sessao, corpo) =>
    respostaDeUsuarios(
      await criarTenant(
        db(),
        sessao.ctx,
        {
          nome: texto(corpo.nome),
          tipo: texto(corpo.tipo),
          emailAdmin: texto(corpo.emailAdmin),
          nomeAdmin: texto(corpo.nomeAdmin),
        },
        relogioDoSistema,
      ),
    ),
  );
}
