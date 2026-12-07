import { criarAcesso, type Acesso } from '@thrust/domain';
import { db } from './db.ts';

// Um Acesso por processo, como o Db. As variáveis são lidas na primeira requisição, e não na
// carga do módulo, para o build não precisar delas.
const global = globalThis as unknown as { __thrustAcesso?: Acesso };

function exigir(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`${nome} não definida`);
  return valor;
}

export function acesso(): Acesso {
  global.__thrustAcesso ??= criarAcesso(db(), {
    segredo: exigir('BETTER_AUTH_SECRET'),
    urlBase: exigir('BETTER_AUTH_URL'),
  });
  return global.__thrustAcesso;
}
