// consultarProduto (A22): o que o agente pode saber do produto, filtrado pelo DOMAIN.
// Sem tema, o resumo para o contexto do turno: só o que é proativo, mais os nomes dos temas
// disponíveis, para o modelo escolher entre eles. Com tema, os itens proativos e reativos dele.
// A tabela de preços (A29) vem em linhas no tema de preço, e não entra no resumo.
// Nunca devolve item interno nem código de categoria, e o item em branco volta sem resposta.
// Produto que não está ativo não é consultado (A24).
import type { Cliente, Transacao } from '../base/index.ts';
import type { ErroTool } from '../conversas/index.ts';

type Leitor = Cliente | Transacao;

export interface ItemProduto {
  tipo: 'fato' | 'diferencial' | 'objecao' | 'restricao' | 'proibido' | 'faq' | 'politica';
  tema: string;
  titulo: string;
  /** Texto para o cliente. Numa política, pode faltar quando os detalhes bastam. */
  resposta: string | null;
  /** O tema existe, mas não tem resposta aprovada: o agente não improvisa, o especialista confirma. */
  semResposta?: true;
  perguntaAntes?: string;
  tipologia?: string;
  detalhes?: Record<string, unknown>;
}

export interface ResumoProduto {
  ok: true;
  tipo: 'resumo';
  produto: {
    nome: string;
    endereco: string | null;
    bairro: string | null;
    cidade: string | null;
    uf: string | null;
    estagioObra: string | null;
    rotuloAtendente: string;
    formatosAtendimento: string[];
    tipologias: {
      nome: string;
      dormitorios: number;
      suites: number | null;
      areaM2: string | null;
      descricao: string | null;
    }[];
    categorias: string[];
  };
  itens: ItemProduto[];
  temas: string[];
}

export type ResultadoConsulta =
  ResumoProduto | { ok: true; tipo: 'tema'; tema: string; itens: ItemProduto[] } | ErroTool;

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** Tema do preço "a partir de" do produto e da tabela de preços. */
const TEMA_PRECO = 'preco';

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function consultarProduto(
  db: Leitor,
  p: { produtoId: string; tema?: string },
): Promise<ResultadoConsulta> {
  const produto = await db.produtos.findUnique({
    where: { id: p.produtoId },
    include: {
      tipologias: { orderBy: { codigo: 'asc' } },
      categorias: { orderBy: { createdAt: 'asc' } },
      politicas: { where: { exposicao: { not: 'interno' } }, orderBy: { tipo: 'asc' } },
      precos: {
        orderBy: [{ precoMin: 'asc' }, { tipologia: { dormitorios: 'asc' } }, { areaM2: 'asc' }],
        include: { tipologia: true, categoria: true },
      },
      notas: {
        where: { exposicao: { not: 'interno' }, tipo: { not: 'pendencia' } },
        orderBy: { createdAt: 'asc' },
        include: { tipologia: true },
      },
    },
  });
  if (!produto || produto.status !== 'ativo') {
    return {
      ok: false,
      codigo: 'parametro_invalido',
      orientacao: 'Este produto não está disponível para atendimento.',
    };
  }

  // Troca o código interno de cada categoria pelo rótulo do cliente (A22).
  const rotulos = new Map(produto.categorias.map((c) => [c.codigo, c.rotuloCliente]));
  const trocarCodigos = (texto: string) =>
    [...rotulos].reduce(
      (t, [codigo, rotulo]) => t.replace(new RegExp(`(?<![\\w-])${escapar(codigo)}(?![\\w-])`, 'g'), rotulo),
      texto,
    );
  const trocarNoValor = (v: unknown): unknown =>
    typeof v === 'string'
      ? (rotulos.get(v) ?? trocarCodigos(v))
      : Array.isArray(v)
        ? v.map(trocarNoValor)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trocarNoValor(x)]))
          : v;

  const itens: (ItemProduto & { proativo: boolean })[] = [
    ...produto.notas
      .filter((n) => n.tema)
      .map((n) => ({
        tipo: n.tipo as ItemProduto['tipo'],
        tema: n.tema!,
        titulo: n.titulo,
        resposta: n.texto ? trocarCodigos(n.texto) : null,
        ...(n.texto ? {} : { semResposta: true as const }),
        ...(n.perguntaAntes ? { perguntaAntes: trocarCodigos(n.perguntaAntes) } : {}),
        ...(n.tipologia ? { tipologia: n.tipologia.nome } : {}),
        proativo: n.exposicao === 'proativo',
      })),
    ...produto.politicas.map((pol) => {
      const valor = pol.valor as Record<string, unknown>;
      const semResposta =
        !pol.textoCliente && Object.values(valor).every((v) => v === null || (Array.isArray(v) && !v.length));
      return {
        tipo: 'politica' as const,
        tema: pol.tipo,
        titulo: pol.tipo,
        resposta: semResposta ? null : pol.textoCliente ? trocarCodigos(pol.textoCliente) : null,
        ...(semResposta
          ? { semResposta: true as const }
          : { detalhes: trocarNoValor(valor) as Record<string, unknown> }),
        proativo: pol.exposicao === 'proativo',
      };
    }),
  ];
  if (produto.precos.length) {
    itens.push({
      tipo: 'fato',
      tema: TEMA_PRECO,
      titulo: 'tabela_precos',
      resposta: null,
      detalhes: {
        linhas: produto.precos.map((l) => ({
          planta: l.tipologia.nome,
          categoria: l.categoria.rotuloCliente,
          areaM2: l.areaM2.toString().replace('.', ','),
          precoAPartirDe: Number(l.precoMin).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
          ...(l.vagas === null ? {} : { vagas: l.vagas }),
        })),
      },
      proativo: false,
    });
  }
  const temas = [...new Set(itens.map((i) => i.tema))].sort();
  const semMarca = ({ proativo: _, ...i }: ItemProduto & { proativo: boolean }): ItemProduto => i;

  if (p.tema !== undefined) {
    const procurado = normalizar(p.tema);
    const doTema = itens.filter((i) => normalizar(i.tema) === procurado);
    if (!doTema.length) {
      return {
        ok: false,
        codigo: 'parametro_invalido',
        orientacao: `Tema sem informação neste produto. Temas disponíveis: ${temas.join(', ')}.`,
      };
    }
    return { ok: true, tipo: 'tema', tema: doTema[0]!.tema, itens: doTema.map(semMarca) };
  }

  return {
    ok: true,
    tipo: 'resumo',
    produto: {
      nome: produto.nome,
      endereco: produto.endereco,
      bairro: produto.bairro,
      cidade: produto.cidade,
      uf: produto.uf,
      estagioObra: produto.estagioObra,
      rotuloAtendente: produto.rotuloAtendente ?? 'especialista',
      formatosAtendimento: produto.formatosAtendimento,
      tipologias: produto.tipologias.map((t) => ({
        nome: t.nome,
        dormitorios: t.dormitorios,
        suites: t.suites,
        areaM2: t.areaMinM2 ? t.areaMinM2.toString().replace('.', ',') : null,
        descricao: t.descricao ? trocarCodigos(t.descricao) : null,
      })),
      categorias: produto.categorias.map((c) => c.rotuloCliente),
    },
    itens: itens.filter((i) => i.proativo).map(semMarca),
    temas,
  };
}
