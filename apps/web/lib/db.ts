import { criarDb, criarPool, type Db } from '@thrust/domain';

// Um Db por processo. Em dev, o hot reload recria módulos: o globalThis guarda a instância.
const global = globalThis as unknown as { __thrustDb?: Db };

export function db(): Db {
  if (!global.__thrustDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL não definida');
    global.__thrustDb = criarDb(criarPool(url, Number(process.env.DB_POOL_MAX ?? 5), process.env.DATABASE_CA_CERT));
  }
  return global.__thrustDb;
}
