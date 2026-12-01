// Cliente do banco. O pool é um só por processo, compartilhado pelo Prisma e,
// no worker, pelo Graphile, para o número de conexões ser previsível (A17).
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';
import type { Ctx } from './ctx.ts';

/** Tabelas com dados de lead: só são consultadas com ctx (spec, "Acesso e permissões"). */
export const TABELAS_COM_ESCOPO = Object.freeze([
  'Leads',
  'Conversas',
  'Mensagens',
  'Visitas',
  'ResultadosVisita',
  'Qualificacoes',
  'DadosLead',
  'AcessosLead',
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

export interface Db {
  readonly pool: pg.Pool;
  /** Cliente para as consultas. Sem ctx, as tabelas com escopo recusam a consulta. */
  cliente(ctx?: Ctx): Cliente;
  fechar(): Promise<void>;
}

export function criarPool(connectionString: string, max: number): pg.Pool {
  return new pg.Pool({ connectionString, max });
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
