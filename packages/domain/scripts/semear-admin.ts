// Cria o tenant da plataforma, o papel admin_thrust e o primeiro admin do painel (plano, B1 e B2).
// Pode rodar de novo: completa o que faltar e não troca a senha de quem já existe.
// A senha vem do ambiente de quem roda e nunca fica no repositório nem no app spec:
//   ADMIN_EMAIL=... ADMIN_NOME=... ADMIN_SENHA=... npm run acesso:seed -w @thrust/domain
import { criarDb, criarPool, relogioDoSistema } from '../src/base/index.ts';
import { semearAdmin } from '../src/acesso/index.ts';

function exigir(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`${nome} não definida`);
  return valor;
}

const url = exigir('DATABASE_URL_DIRECT');
const admin = { email: exigir('ADMIN_EMAIL'), nome: exigir('ADMIN_NOME'), senha: exigir('ADMIN_SENHA') };

const db = criarDb(criarPool(url, 2, process.env.DATABASE_CA_CERT));
try {
  const { usuarioCriado } = await semearAdmin(db, admin, relogioDoSistema);
  console.log(
    usuarioCriado
      ? `admin ${admin.email} criado`
      : `admin ${admin.email} já existia: a senha não foi alterada (use npm run acesso:senha)`,
  );
} finally {
  await db.fechar();
}
