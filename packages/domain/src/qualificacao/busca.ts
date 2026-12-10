// buscarProdutos: alternativas para o lead. Sozinha, olha qualquer produto ativo. Para o agente
// vale buscarIndicacoes, que filtra pela trava da indicação (A37) e, quando não há produto a
// indicar, marca o lead para a equipe na mesma transação.
// Só produtos ativos (A24), sem os que o lead já tem desqualificados nem os em que o que ele
// declarou contradiz um critério. Os compatíveis vêm antes dos que ainda pedem informação.
// Os filtros do modelo valem só para a busca: o que o lead declara é gravado por registrarQualificacao.
import type { Relogio, Transacao } from '../base/index.ts';
import type { Finalidade } from '../generated/prisma/enums.ts';
import type { ErroTool } from '../conversas/index.ts';
import { marcarIndicacaoPendente, travaDaConversa, type ProdutoDaTrava } from '../indicacao/index.ts';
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
  p: {
    leadId: string;
    excluirProdutoId?: string;
    filtros?: FiltrosBusca;
    /** A trava da indicação: produto que ela não permite fica de fora. */
    permite?: (produto: ProdutoDaTrava) => boolean;
  },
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
    if (p.permite && !p.permite(c)) continue;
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

/** O que o agente faz quando não há produto a indicar. A regra da indicação não vai ao lead. */
export const ORIENTACAO_INDICACAO = Object.freeze({
  naoPermitida:
    'Por aqui você atende só o empreendimento desta conversa: não informe nem ofereça outro. Não negue que outros empreendimentos existem e não explique o motivo. Diga ao lead que por aqui você atende este empreendimento e que a equipe pode ajudar com outras opções, sem prometer prazo. A equipe já foi avisada: não transfira a conversa por isso.',
  semProduto:
    'Não há outro empreendimento para indicar a este lead agora: não invente opção. Diga que a equipe pode ajudar com outras opções, sem prometer prazo. A equipe já foi avisada: não transfira a conversa por isso.',
  desqualificado:
    'Não há outro empreendimento para indicar a este lead: não chame buscarProdutos nem ofereça outro. Na resposta, diga primeiro, com educação, o que o empreendimento pede e não bateu (requisitoNaoAtendido). Depois diga que a equipe pode ajudar com outras opções, sem prometer prazo. A equipe já foi avisada: não transfira a conversa por isso.',
});

export type ResultadoBuscaIndicacoes = { produtos: ProdutoEncontrado[]; orientacao?: string } | ErroTool;

/**
 * A busca do agente: só os produtos que a trava da indicação permite para a conversa. Sem produto a
 * indicar, grava a marcação para a equipe. Quando é a trava que não deixa nenhum produto, devolve
 * indicacao_nao_permitida; quando nenhum produto permitido serve ao lead, a lista vem vazia.
 */
export async function buscarIndicacoes(
  tx: Transacao,
  p: { conversaId: string; leadId: string; filtros?: FiltrosBusca },
  relogio: Relogio,
): Promise<ResultadoBuscaIndicacoes> {
  const { produtoAtivoId } = await tx.conversas.findUniqueOrThrow({
    where: { id: p.conversaId },
    select: { produtoAtivoId: true },
  });
  const trava = await travaDaConversa(tx, p);
  const { produtos } = await buscarProdutos(
    tx,
    {
      leadId: p.leadId,
      ...(produtoAtivoId ? { excluirProdutoId: produtoAtivoId } : {}),
      ...(p.filtros ? { filtros: p.filtros } : {}),
      permite: trava.permite,
    },
    relogio,
  );
  if (produtos.length) return { produtos };

  await marcarIndicacaoPendente(tx, p, relogio);
  const outros = await tx.produtos.findMany({
    where: { status: 'ativo', ...(produtoAtivoId ? { id: { not: produtoAtivoId } } : {}) },
    select: { id: true, indicacao: true, tenantId: true },
  });
  if (trava.origem && !outros.some(trava.permite)) {
    return { ok: false, codigo: 'indicacao_nao_permitida', orientacao: ORIENTACAO_INDICACAO.naoPermitida };
  }
  return { produtos: [], orientacao: ORIENTACAO_INDICACAO.semProduto };
}

/**
 * Na desqualificação: se não há produto a indicar, o lead já fica marcado para a equipe, sem o
 * agente chamar a busca. Devolve se o lead ficou sem indicação.
 */
export async function marcarSeNaoHaIndicacao(
  tx: Transacao,
  p: { conversaId: string; leadId: string },
  relogio: Relogio,
): Promise<boolean> {
  const r = await buscarIndicacoes(tx, p, relogio);
  return !('produtos' in r) || r.produtos.length === 0;
}
