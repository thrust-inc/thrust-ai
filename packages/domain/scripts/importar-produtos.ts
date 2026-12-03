// Carga de produtos (C7): lê os arquivos do catálogo e grava cada produto, sem duplicar.
// Uso: npm run catalogo:importar -w @thrust/domain [-- arquivo.json ...]
// Sem arquivos, importa todos os .json de packages/domain/catalogo.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarDb, criarPool, relogioDoSistema } from '../src/base/index.ts';
import { lerArquivoProduto, importarProduto } from '../src/catalogo/index.ts';

const url = process.env.DATABASE_URL_DIRECT;
if (!url) throw new Error('DATABASE_URL_DIRECT não definida');

const pasta = fileURLToPath(new URL('../catalogo/', import.meta.url));
const pedidos = process.argv.slice(2);
const arquivos = pedidos.length
  ? pedidos.map((a) => resolve(a))
  : readdirSync(pasta)
      .filter((a) => a.endsWith('.json'))
      .sort()
      .map((a) => resolve(pasta, a));

// Lê tudo antes de gravar: um arquivo inválido não deixa a carga pela metade.
const cargas = arquivos.map((a) => ({ arquivo: a, carga: lerArquivoProduto(JSON.parse(readFileSync(a, 'utf8'))) }));
const db = criarDb(criarPool(url, 2, process.env.DATABASE_CA_CERT));
try {
  for (const { arquivo, carga } of cargas) {
    const { produtoId } = await importarProduto(db, carga, relogioDoSistema);
    console.log(`${carga.produto.codigo} (${produtoId}) importado de ${arquivo}`);
  }
} finally {
  await db.fechar();
}
