// buscarProdutos: alternativas para o lead, de qualquer incorporadora (o lead é da Thrust).
// Só produtos ativos (A24), sem os que o lead já tem desqualificados nem os em que o que ele
// declarou contradiz um critério. Os compatíveis vêm antes dos que ainda pedem informação.
// Os filtros do modelo valem só para a busca: o que o lead declara é gravado por registrarQualificacao.
import type { Relogio, Transacao } from '../base/index.ts';
import type { Finalidade } from '../generated/prisma/enums.ts';
import { avaliarCompatibilidade, salarioMinimoEm } from './compatibilidade.ts';
import { paraCompatibilidade, produtoParaCompatibilidade } from './qualificacao.ts';

export const MAXIMO_PRODUTOS_BUSCA = 3;

export interface FiltrosBusca {
  regiao?: string;
  finalidade?: Finalidade;
  faixaRenda?: { minSm: number; maxSm: number | null };
  dormitorios?: number;
}

export interface ProdutoEncontrado {
  id: string;
  nome: string;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  estagioObra: string | null;
  precoAPartirDe: string | null;
  tipologias: string[];
  /** Os dados do lead já atendem; senão, ainda faltam informações para qualificar. */
  compativel: boolean;
}

export async function buscarProdutos(
  tx: Transacao,
  p: { leadId: string; excluirProdutoId?: string; filtros?: FiltrosBusca },
  relogio: Relogio,
): Promise<{ produtos: ProdutoEncontrado[] }> {
  const agora = relogio.agora();
  const sm = salarioMinimoEm(agora);
  const f = p.filtros ?? {};
  const base = paraCompatibilidade(await tx.dadosLead.findUnique({ where: { leadId: p.leadId } }), sm);
  const dados = {
    ...base,
    ...(f.regiao ? { regioes: [f.regiao] } : {}),
    ...(f.finalidade ? { finalidade: f.finalidade } : {}),
    ...(f.faixaRenda ? { renda: f.faixaRenda } : {}),
  };
  const desqualificados = (
    await tx.qualificacoes.findMany({
      where: { leadId: p.leadId, status: 'desqualificado' },
      select: { produtoId: true },
    })
  ).map((q) => q.produtoId);
  const candidatos = await tx.produtos.findMany({
    where: {
      status: 'ativo',
      id: { notIn: [...desqualificados, ...(p.excluirProdutoId ? [p.excluirProdutoId] : [])] },
      ...(f.dormitorios !== undefined ? { tipologias: { some: { dormitorios: f.dormitorios } } } : {}),
    },
    include: {
      tipologias: { orderBy: { dormitorios: 'asc' } },
      notas: { where: { titulo: 'preco_a_partir_de', exposicao: { not: 'interno' } }, take: 1 },
    },
    orderBy: { nome: 'asc' },
  });

  const avaliados: ProdutoEncontrado[] = [];
  for (const c of candidatos) {
    const r = avaliarCompatibilidade(dados, await produtoParaCompatibilidade(tx, c.id), sm);
    if (r.resultado === 'incompativel') continue;
    avaliados.push({
      id: c.id,
      nome: c.nome,
      bairro: c.bairro,
      cidade: c.cidade,
      uf: c.uf,
      estagioObra: c.estagioObra,
      precoAPartirDe: c.notas[0]?.texto || null,
      tipologias: [...new Set(c.tipologias.map((t) => t.nome))],
      compativel: r.resultado === 'compativel',
    });
  }
  avaliados.sort((a, b) => Number(b.compativel) - Number(a.compativel));
  return { produtos: avaliados.slice(0, MAXIMO_PRODUTOS_BUSCA) };
}
