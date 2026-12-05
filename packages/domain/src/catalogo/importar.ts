// Import do produto (C7): grava a carga numa transação e pode rodar de novo sem duplicar.
// Produto, tipologias, categorias, políticas e personas são atualizados pela chave (código ou
// tipo) e mantêm o id. Notas, janelas e a tabela de preços são trocadas inteiras.
// Bloqueios de visita são da operação e não são tocados.
import type { Db, Relogio } from '../base/index.ts';
import type { CargaProduto } from './arquivo.ts';
import { avaliarProdutoCompleto, ErroProdutoIncompleto } from './completo.ts';

// O Prisma tipa Json como InputJsonValue, que não aceita interfaces sem index signature.
const json = (v: unknown) => v as object;
const hora = (hhmm: string) => new Date(`1970-01-01T${hhmm}:00Z`);

export async function importarProduto(
  db: Db,
  carga: CargaProduto,
  relogio: Relogio,
): Promise<{ tenantId: string; produtoId: string }> {
  // A24: produto incompleto não fica ativo. Sem ativação, não há campanha nem indicação do produto.
  if (carga.produto.status === 'ativo') {
    const { completo, faltando } = avaliarProdutoCompleto(carga);
    if (!completo) throw new ErroProdutoIncompleto(carga.produto.codigo, faltando);
  }
  const agora = relogio.agora();
  const datas = { createdAt: agora, updatedAt: agora };
  return db.cliente().$transaction(
    async (tx) => {
      const tenant =
        (await tx.tenants.findFirst({ where: { nome: carga.tenant.nome, tipo: 'incorporadora' } })) ??
        (await tx.tenants.create({ data: { nome: carga.tenant.nome, tipo: 'incorporadora', ...datas } }));

      const { criteriosQualificacao, faixasRenda, ...camposProduto } = carga.produto;
      const dadosProduto = {
        ...camposProduto,
        tenantId: tenant.id,
        criteriosQualificacao: json(criteriosQualificacao),
        faixasRenda: json(faixasRenda),
        updatedAt: agora,
      };
      const produto = await tx.produtos.upsert({
        where: { codigo: carga.produto.codigo },
        create: { ...dadosProduto, createdAt: agora },
        update: dadosProduto,
      });
      const produtoId = produto.id;

      const tipologiaIds = new Map<string, string>();
      for (const t of carga.tipologias) {
        const r = await tx.tipologias.upsert({
          where: { produtoId_codigo: { produtoId, codigo: t.codigo } },
          create: { ...t, produtoId, ...datas },
          update: { ...t, updatedAt: agora },
        });
        tipologiaIds.set(t.codigo, r.id);
      }

      const categoriaIds = new Map<string, string>();
      for (const c of carga.categorias) {
        const r = await tx.categoriasUnidade.upsert({
          where: { produtoId_codigo: { produtoId, codigo: c.codigo } },
          create: { ...c, produtoId, ...datas },
          update: { ...c, updatedAt: agora },
        });
        categoriaIds.set(c.codigo, r.id);
      }

      await tx.precosUnidade.deleteMany({ where: { produtoId } });
      await tx.precosUnidade.createMany({
        data: carga.precos.map(({ tipologia, categoria, ...l }) => ({
          ...l,
          produtoId,
          tipologiaId: tipologiaIds.get(tipologia)!,
          categoriaId: categoriaIds.get(categoria)!,
          ...datas,
        })),
      });

      for (const p of carga.politicas) {
        const dados = { ...p, valor: json(p.valor) };
        await tx.politicasProduto.upsert({
          where: { produtoId_tipo: { produtoId, tipo: p.tipo } },
          create: { ...dados, produtoId, ...datas },
          update: { ...dados, updatedAt: agora },
        });
      }

      await tx.notasProduto.deleteMany({ where: { produtoId } });
      await tx.notasProduto.createMany({
        data: carga.notas.map(({ tipologia, ...n }) => ({
          ...n,
          produtoId,
          tipologiaId: tipologia ? tipologiaIds.get(tipologia)! : null,
          ...datas,
        })),
      });

      await tx.janelasVisita.deleteMany({ where: { produtoId } });
      await tx.janelasVisita.createMany({
        data: carga.janelas.map((j) => ({
          produtoId,
          diaSemana: j.diaSemana,
          horaInicio: hora(j.horaInicio),
          horaFim: hora(j.horaFim),
          duracaoSlotMin: j.duracaoSlotMin,
          ...datas,
        })),
      });

      const personaIds = new Map<string, string>();
      for (const p of carga.personas) {
        const dados = { ...p, instrucoesPorPolitica: json(p.instrucoesPorPolitica) };
        const r = await tx.perfisComprador.upsert({
          where: { produtoId_codigo: { produtoId, codigo: p.codigo } },
          create: { ...dados, produtoId, ...datas },
          update: { ...dados, updatedAt: agora },
        });
        personaIds.set(p.codigo, r.id);
      }

      // O anúncio pode já existir sem produto, criado pela ENTRADA quando chegou antes do import (A20).
      for (const { persona, ...a } of carga.anuncios) {
        const dados = { ...a, produtoId, perfilCompradorId: persona ? personaIds.get(persona)! : null };
        await tx.anunciosMeta.upsert({
          where: { sourceId: a.sourceId },
          create: { ...dados, ...datas },
          update: { ...dados, updatedAt: agora },
        });
      }

      return { tenantId: tenant.id, produtoId };
    },
    { timeout: 30_000 },
  );
}
