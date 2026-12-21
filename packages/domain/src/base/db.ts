// Cliente do banco. O pool é um só por processo, compartilhado pelo Prisma e,
// no worker, pelo Graphile, para o número de conexões ser previsível (A17).
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';
import type { Ctx } from './ctx.ts';

/**
 * Tabelas que só são consultadas com ctx (spec, "Acesso e permissões"): as de dados de lead e
 * os convites.
 */
export const TABELAS_COM_ESCOPO = Object.freeze([
  'Leads',
  'Conversas',
  'Mensagens',
  'Visitas',
  'ResultadosVisita',
  'Qualificacoes',
  'DadosLead',
  'AcessosLead',
  'RespostasObjetivo',
  'Convites',
] as const);

const comEscopo = new Set<string>(TABELAS_COM_ESCOPO);

export class ErroSemCtx extends Error {
  readonly tabela: string;
  constructor(tabela: string, operacao: string) {
    super(`Consulta a ${tabela}.${operacao} sem ctx. Use db.cliente(ctx).`);
    this.name = 'ErroSemCtx';
    this.tabela = tabela;
  }
}

function estender(base: PrismaClient, ctx: Ctx | undefined) {
  return base.$extends({
    name: 'escopo',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (!ctx && comEscopo.has(model)) throw new ErroSemCtx(model, operation);
          return query(args);
        },
      },
    },
  });
}

export type Cliente = ReturnType<typeof estender>;

/** Cliente dentro de uma transação interativa. */
export type Transacao = Parameters<Parameters<Cliente['$transaction']>[0]>[0];

export interface Db {
  readonly pool: pg.Pool;
  /** Cliente para as consultas. Sem ctx, as tabelas com escopo recusam a consulta. */
  cliente(ctx?: Ctx): Cliente;
  fechar(): Promise<void>;
}

// Parâmetros de SSL da URL que o pg lê por cima da opção ssl.
const PARAMETROS_SSL = ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat', 'ssl'];

/**
 * Opções do pg para a URL. O banco gerenciado da DO usa uma CA própria, e o pg trata
 * sslmode=require como verify-full: sem a CA, a conexão falha. Com a CA
 * (DATABASE_CA_CERT, vinda de ${db.CA_CERT}), o TLS verifica o certificado com ela.
 */
export function opcoesConexao(connectionString: string, ca?: string): pg.PoolConfig {
  if (!ca) return { connectionString };
  const url = new URL(connectionString);
  for (const p of PARAMETROS_SSL) url.searchParams.delete(p);
  return { connectionString: url.toString(), ssl: { ca, rejectUnauthorized: true } };
}

export function criarPool(connectionString: string, max: number, ca?: string): pg.Pool {
  const pool = new pg.Pool({ ...opcoesConexao(connectionString, ca), max });
  // Uma conexão ociosa encerrada pelo servidor emite 'error' no pool; sem handler, o
  // processo cai. O pool descarta a conexão e abre outra na próxima consulta.
  pool.on('error', (erro) => console.error('pool do banco: conexão ociosa com erro', erro.message));
  return pool;
}

export function criarDb(pool: pg.Pool): Db {
  const base = new PrismaClient({ adapter: new PrismaPg(pool) });
  const semCtx = estender(base, undefined);
  let fechado = false;
  return {
    pool,
    cliente: (ctx) => (ctx ? estender(base, ctx) : semCtx),
    async fechar() {
      if (fechado) return;
      fechado = true;
      await base.$disconnect();
      await pool.end();
    },
  };
}
