// Conclusão do cadastro pelo convite: cria o usuário com a senha. Não abre sessão: quem aceita
// entra depois pela tela de login.
import { aceitarConvite, relogioDoSistema } from '@thrust/domain';
import { LIMITE_ACEITAR, responder, rotaDoConvite } from '../../../../lib/convite.ts';
import { db } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return rotaDoConvite(req, LIMITE_ACEITAR, async (corpo) => {
    const r = await aceitarConvite(
      db(),
      { token: corpo.token, nome: corpo.nome, senha: corpo.senha },
      relogioDoSistema,
    );
    return r.ok ? responder(r) : responder({ erro: r.codigo }, 400);
  });
}
