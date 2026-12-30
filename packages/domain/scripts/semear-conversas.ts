// Conversas fictícias para testar o painel, com os produtos fictícios de test/catalogo. Só no preview
// e no dev: pede CONVERSAS_FICTICIAS=true, que o spec da produção não tem. Roda depois do
// acesso:seed e pode rodar de novo: com as conversas já gravadas, não faz nada.
//   CONVERSAS_FICTICIAS=true npm run conversas:seed -w @thrust/domain
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { criarDb, criarPool, relogioDoSistema } from '../src/base/index.ts';
import { lerArquivoProduto } from '../src/catalogo/index.ts';
import { semearConversasFicticias } from '../src/demonstracao/index.ts';

if (process.env.CONVERSAS_FICTICIAS !== 'true') {
  // Sem erro: é assim que se desliga o passo, e o deploy do preview segue.
  console.log('CONVERSAS_FICTICIAS não é true: as conversas fictícias não entram neste banco');
  process.exit(0);
}
const url = process.env.DATABASE_URL_DIRECT;
if (!url) throw new Error('DATABASE_URL_DIRECT não definida');

const pasta = new URL('../test/catalogo/', import.meta.url);
const cargas = readdirSync(fileURLToPath(pasta))
  .filter((a) => a.startsWith('ficticio-') && a.endsWith('.json'))
  .sort()
  .map((a) => lerArquivoProduto(JSON.parse(readFileSync(new URL(a, pasta), 'utf8'))));

const db = criarDb(criarPool(url, 2, process.env.DATABASE_CA_CERT));
try {
  const { conversas } = await semearConversasFicticias(db, cargas, relogioDoSistema);
  console.log(conversas ? `${conversas} conversas fictícias criadas` : 'as conversas fictícias já estavam no banco');
} finally {
  await db.fechar();
}
