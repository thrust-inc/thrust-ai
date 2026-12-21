// consultarProduto (A22): o que o agente pode saber do produto, filtrado pelo DOMAIN.
// Sem tema, o resumo para o contexto do turno: só o que é proativo, mais os nomes dos temas
// disponíveis, para o modelo escolher entre eles. Com tema, os itens proativos e reativos dele.
// Nunca devolve item interno nem código de categoria, e o item em branco volta sem resposta.
// O item com_renda só sai pelo tema, e só para o lead que já informou a renda.
// Produto que não está ativo não é consultado (A24).
import type { Cliente, Transacao } from '../base/index.ts';
import type { ErroTool } from '../conversas/index.ts';
import { acharTermoReservado, type AssuntoReservado } from './reservado.ts';

type Leitor = Cliente | Transacao;
type ItemComMarca = ItemProduto & { proativo: boolean; comRenda: boolean };

export interface ItemProduto {
  tipo: 'fato' | 'diferencial' | 'objecao' | 'restricao' | 'proibido' | 'faq' | 'politica';
  tema: string;
  titulo: string;
  /** Texto para o cliente. Numa política, pode faltar quando os detalhes bastam. */
  resposta: string | null;
  /** O tema existe, mas não tem resposta aprovada: o agente não improvisa, o especialista confirma. */
  semResposta?: true;
  perguntaAntes?: string;
  /** Dúvida frequente: o que a resposta não pode dizer. */
  naoDizer?: string;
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
    /** Onde a visita acontece, quando não é no endereço do produto; null, no endereço do produto. */
    enderecoVisita: string | null;
    estagioObra: string | null;
    rotuloAtendente: string;
    formatosAtendimento: string[];
    /**
     * As plantas do produto (A29, A30): as tipologias agrupadas pelo nome, com as áreas em que a
     * planta existe. Preço, categoria e vaga são de cada tipologia e não entram aqui.
     */
    tipologias: {
      nome: string;
      dormitorios: number;
      suites: number | null;
      areasM2: string[];
      descricao: string | null;
    }[];
  };
  itens: ItemProduto[];
  temas: string[];
  /** Assuntos reservados: o que o agente sabe e o que diz no lugar. Os termos vetados não vêm. */
  reservado: Pick<AssuntoReservado, 'assunto' | 'saber' | 'dizer'>[];
}

export interface TemaProduto {
  ok: true;
  tipo: 'tema';
  tema: string;
  itens: ItemProduto[];
  /** Há item do tema que só sai depois que o lead informar a renda (exposição com_renda). */
  falta?: string[];
  rendaRecusada?: true;
  orientacao?: string;
}

export type ResultadoConsulta = ResumoProduto | TemaProduto | ErroTool;

const ORIENTACAO_FALTA_RENDA =
  'Há mais informação sobre este tema, que só pode ser dada depois que o lead informar a renda. Não afirme nem negue o que não está nos itens. Diga que precisa de mais alguns detalhes para informar certo e conduza a conversa até a renda, do menos invasivo para o mais. Não diga que a resposta depende da renda. Quando a renda estiver registrada, consulte o tema de novo.';
const ORIENTACAO_RENDA_RECUSADA =
  'Há mais informação sobre este tema, que não pode ser dada sem a renda do lead, e ele preferiu não informar. Não insista: não afirme nem negue o que não está nos itens, diga que o atendente do produto esclarece esse ponto e siga o atendimento.';

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function consultarProduto(
  db: Leitor,
  p: { produtoId: string; tema?: string; leadId?: string },
): Promise<ResultadoConsulta> {
  const produto = await db.produtos.findUnique({
    where: { id: p.produtoId },
    include: {
      tipologias: { orderBy: [{ dormitorios: 'asc' }, { nome: 'asc' }, { areaM2: 'asc' }] },
      categorias: { orderBy: { createdAt: 'asc' } },
      politicas: { where: { exposicao: { not: 'interno' } }, orderBy: { tipo: 'asc' } },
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

  // O detalhe da política não leva ao agente o rótulo que nomeia um assunto reservado (no Torre
  // Bela Vista, o rótulo da categoria de unidade).
  const reservados = produto.assuntosReservados as AssuntoReservado[];
  const ehReservado = (v: unknown) => typeof v === 'string' && acharTermoReservado(reservados, v) !== null;
  const semReservado = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.filter((x) => !ehReservado(x)).map(semReservado)
      : typeof v === 'object' && v !== null
        ? Object.fromEntries(
            Object.entries(v)
              .filter(([, x]) => !ehReservado(x))
              .map(([k, x]) => [k, semReservado(x)]),
          )
        : v;

  const itens: ItemComMarca[] = [
    ...produto.notas
      .filter((n) => n.tema)
      .map((n) => ({
        tipo: n.tipo as ItemProduto['tipo'],
        tema: n.tema!,
        titulo: n.titulo,
        resposta: n.texto ? trocarCodigos(n.texto) : null,
        ...(n.texto ? {} : { semResposta: true as const }),
        ...(n.perguntaAntes ? { perguntaAntes: trocarCodigos(n.perguntaAntes) } : {}),
        ...(n.naoDizer ? { naoDizer: n.naoDizer } : {}),
        ...(n.tipologia ? { tipologia: n.tipologia.nome } : {}),
        proativo: n.exposicao === 'proativo',
        comRenda: n.exposicao === 'com_renda',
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
          : { detalhes: semReservado(trocarNoValor(valor)) as Record<string, unknown> }),
        proativo: pol.exposicao === 'proativo',
        comRenda: pol.exposicao === 'com_renda',
      };
    }),
  ];
  const temas = [...new Set(itens.map((i) => i.tema))].sort();
  const semMarca = ({ proativo: _, comRenda: __, ...i }: ItemComMarca): ItemProduto => i;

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
    const base = { ok: true as const, tipo: 'tema' as const, tema: doTema[0]!.tema };
    if (!doTema.some((i) => i.comRenda)) return { ...base, itens: doTema.map(semMarca) };
    // O item com_renda fala das categorias de unidade: só sai para quem já informou a renda.
    const dados = p.leadId ? await db.dadosLead.findUnique({ where: { leadId: p.leadId } }) : null;
    if (dados && !dados.rendaRecusada && (dados.renda !== null || dados.rendaMinSm !== null)) {
      return { ...base, itens: doTema.map(semMarca) };
    }
    const itensLivres = doTema.filter((i) => !i.comRenda).map(semMarca);
    return dados?.rendaRecusada
      ? { ...base, itens: itensLivres, falta: [], rendaRecusada: true, orientacao: ORIENTACAO_RENDA_RECUSADA }
      : { ...base, itens: itensLivres, falta: ['renda'], orientacao: ORIENTACAO_FALTA_RENDA };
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
      enderecoVisita: produto.enderecoVisita,
      estagioObra: produto.estagioObra,
      rotuloAtendente: produto.rotuloAtendente ?? 'especialista',
      formatosAtendimento: produto.formatosAtendimento,
      tipologias: [...new Set(produto.tipologias.map((t) => t.nome))].map((nome) => {
        const daPlanta = produto.tipologias.filter((t) => t.nome === nome);
        const areas = [...new Set(daPlanta.flatMap((t) => (t.areaM2 === null ? [] : [Number(t.areaM2)])))];
        const descricoes = [...new Set(daPlanta.flatMap((t) => (t.descricao ? [trocarCodigos(t.descricao)] : [])))];
        return {
          nome,
          dormitorios: daPlanta[0]!.dormitorios,
          suites: daPlanta.find((t) => t.suites !== null)?.suites ?? null,
          areasM2: areas.sort((a, b) => a - b).map((a) => a.toString().replace('.', ',')),
          descricao: descricoes.length ? descricoes.join(' ') : null,
        };
      }),
    },
    itens: itens.filter((i) => i.proativo).map(semMarca),
    temas,
    reservado: reservados.map(({ assunto, saber, dizer }) => ({
      assunto,
      saber,
      dizer,
    })),
  };
}
