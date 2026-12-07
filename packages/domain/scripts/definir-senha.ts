// Troca a senha de um usuário do painel e encerra as sessões dele (plano, B2: sem envio de
// e-mail na Fase 1, a troca é feita pelo admin).
//   USUARIO_EMAIL=... NOVA_SENHA=... npm run acesso:senha -w @thrust/domain
import { criarDb, criarPool, relogioDoSistema } from '../src/base/index.ts';
import { definirSenha } from '../src/acesso/index.ts';

function exigir(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`${nome} não definida`);
  return valor;
}

const url = exigir('DATABASE_URL_DIRECT');
const entrada = { email: exigir('USUARIO_EMAIL'), senha: exigir('NOVA_SENHA') };

const db = criarDb(criarPool(url, 2, process.env.DATABASE_CA_CERT));
try {
  const { sessoesEncerradas } = await definirSenha(db, entrada, relogioDoSistema);
  console.log(`senha de ${entrada.email} trocada; sessões encerradas: ${sessoesEncerradas}`);
} finally {
  await db.fechar();
}
