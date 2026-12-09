// Preço da planta (A29): o agente dá o preço de uma planta em troca de informação do lead, e o
// DOMAIN só devolve o valor quando a troca aconteceu. O que o lead precisa informar:
// - a renda, sempre que a planta tem unidade em categoria com teto de renda, porque é ela que decide
//   o preço;
// - o que o produto declara em precoPlantaExige;
// - sem uma coisa nem outra, a regra geral: pelo menos uma informação sobre a compra, qualquer uma.
// O valor devolvido é só o que vale para o lead: o modelo não escolhe a categoria da unidade nem
// recebe o preço das outras. As perguntas mais leves que levam à renda são conduta do núcleo.
import type { Cliente, Relogio, Transacao } from '../base/index.ts';
import type { CampoQualificacao } from '../catalogo/index.ts';
import type { ErroTool } from '../conversas/index.ts';
import { avaliarCompatibilidade, salarioMinimoEm } from './compatibilidade.ts';
import { paraCompatibilidade, produtoParaCompatibilidade } from './qualificacao.ts';

export interface OpcaoPreco {
  areaM2: string | null;
  /** Vazio com semResposta: a unidade existe, e o atendente do produto confirma o valor. */
  precoAPartirDe: string | null;
  semResposta?: true;
  vagas?: number;
}

export interface PrecoPlanta {
  ok: true;
  tipo: 'preco_planta';
  planta: string;
  /** null = o preço ainda não é informado: falta o que está em `falta`, ou o lead recusou a renda. */
  opcoes: OpcaoPreco[] | null;
  /** O que falta saber do lead antes do preço, com a renda por último. */
  falta: string[];
  rendaRecusada?: true;
  orientacao: string;
}

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Regra geral: o que falta quando o lead ainda não deu nenhuma informação em troca. */
const UMA_INFORMACAO = 'uma informação sobre a compra';

/** A recusa da renda não é informação dada. */
function deuAlgumaInformacao(d: Awaited<ReturnType<Cliente['dadosLead']['findUnique']>>): boolean {
  if (!d) return false;
  return Boolean(
    d.finalidade ||
    d.usoPretendido ||
    d.paraQuem ||
    d.motivacao ||
    d.situacaoMoradia ||
    d.formaPagamento ||
    d.fgtsOuEntrada ||
    d.quemDecideJunto ||
    d.financiamento ||
    d.regioes.length ||
    d.prazoMeses !== null ||
    d.renda !== null ||
    d.rendaMinSm !== null,
  );
}

const ORIENTACAO_FALTA =
  'Ainda não informe o preço desta planta: falta o que está em falta. Diga que precisa de mais alguns detalhes para informar certo e conduza a conversa até lá, do menos invasivo para o mais. Não diga que o valor depende das respostas.';
const ORIENTACAO_RECUSA =
  'O lead preferiu não dizer o que faltava. Não insista: diga que, com as informações que tem, não consegue informar o valor desta planta, e siga o atendimento.';
const ORIENTACAO_SEM_OPCAO =
  'Não há unidade desta planta para o que o lead procura. Diga isso sem explicar o motivo e ofereça as outras plantas do produto.';
const ORIENTACAO_PRECO =
  'Estes são os valores "a partir de" para este lead, por área. Informe só o da área que ele procura, ou os da planta se ele não disse a área. Item com semResposta: diga que o atendente do produto confirma o valor. Não cite outros valores nem outras condições, e não ligue o valor ao que o lead informou (não diga "com essa renda" nem "no seu caso").';

export async function consultarPrecoPlanta(
  db: Cliente | Transacao,
  p: { produtoId: string; leadId: string; planta: string },
  relogio: Relogio,
): Promise<PrecoPlanta | ErroTool> {
  const produto = await db.produtos.findUnique({
    where: { id: p.produtoId },
    include: { tipologias: { orderBy: [{ dormitorios: 'asc' }, { areaM2: 'asc' }] }, categorias: true },
  });
  if (!produto || produto.status !== 'ativo') {
    return {
      ok: false,
      codigo: 'parametro_invalido',
      orientacao: 'Este produto não está disponível para atendimento.',
    };
  }
  const alvo = normalizar(p.planta);
  const daPlanta = produto.tipologias.filter((t) => normalizar(t.nome) === alvo);
  if (!daPlanta.length) {
    const plantas = [...new Set(produto.tipologias.map((t) => t.nome))];
    return {
      ok: false,
      codigo: 'parametro_invalido',
      orientacao: `planta precisa ser uma destas: ${plantas.join(', ')}.`,
    };
  }
  const base = { ok: true as const, tipo: 'preco_planta' as const, planta: daPlanta[0]!.nome };

  const sm = salarioMinimoEm(relogio.agora());
  const linha = await db.dadosLead.findUnique({ where: { leadId: p.leadId } });
  const dados = paraCompatibilidade(linha, sm);
  const c = avaliarCompatibilidade(dados, await produtoParaCompatibilidade(db, p.produtoId), sm);

  // A renda decide o preço quando alguma unidade da planta está numa categoria com teto de renda.
  const comTeto = new Set(produto.categorias.filter((x) => x.tetoRendaSm !== null).map((x) => x.id));
  const precisaRenda = daPlanta.some((t) => t.categoriaId !== null && comTeto.has(t.categoriaId));
  const informado: Record<CampoQualificacao, boolean> = {
    objetivo: dados.finalidade !== null,
    formaPagamento: dados.formaPagamento !== null,
    faixaRenda: dados.renda !== null,
    regiao: dados.regioes.length > 0,
    prazo: dados.prazoMeses !== null,
    financiamento: dados.financiamento !== null,
    imovelProprio: dados.possuiImovel !== null,
  };
  const exigidos = new Set(produto.precoPlantaExige as CampoQualificacao[]);
  if (precisaRenda) exigidos.add('faixaRenda');
  if (exigidos.size) {
    const falta = [...exigidos].filter((x) => !informado[x]);
    if (falta.length) {
      // A renda é a pergunta mais invasiva: fica por último.
      const ordem = [...falta.filter((x) => x !== 'faixaRenda'), ...(falta.includes('faixaRenda') ? ['renda'] : [])];
      return { ...base, opcoes: null, falta: ordem, orientacao: ORIENTACAO_FALTA };
    }
  } else if (!deuAlgumaInformacao(linha)) {
    return { ...base, opcoes: null, falta: [UMA_INFORMACAO], orientacao: ORIENTACAO_FALTA };
  }
  if (exigidos.has('faixaRenda') && dados.renda === 'recusada') {
    return { ...base, opcoes: null, falta: [], rendaRecusada: true, orientacao: ORIENTACAO_RECUSA };
  }

  const codigoDaCategoria = new Map(produto.categorias.map((x) => [x.id, x.codigo]));
  const elegiveis = new Set(c.enquadramento.categoriasElegiveis);
  const doLead = daPlanta.filter(
    (t) => t.categoriaId === null || elegiveis.has(codigoDaCategoria.get(t.categoriaId) ?? ''),
  );
  if (!doLead.length) return { ...base, opcoes: [], falta: [], orientacao: ORIENTACAO_SEM_OPCAO };

  // Por área, o menor preço entre as unidades em que o lead se enquadra.
  const areas = [...new Set(doLead.map((t) => (t.areaM2 === null ? null : Number(t.areaM2))))].sort(
    (a, b) => (a ?? Infinity) - (b ?? Infinity),
  );
  const opcoes = areas.map((area): OpcaoPreco => {
    const daArea = doLead.filter((t) => (t.areaM2 === null ? null : Number(t.areaM2)) === area);
    const comPreco = daArea.filter((t) => t.precoMin !== null).sort((a, b) => Number(a.precoMin) - Number(b.precoMin));
    const escolhida = comPreco[0] ?? daArea[0]!;
    return {
      areaM2: area === null ? null : area.toString().replace('.', ','),
      ...(escolhida.precoMin === null
        ? { precoAPartirDe: null, semResposta: true as const }
        : { precoAPartirDe: reais(Number(escolhida.precoMin)) }),
      ...(escolhida.vagas === null ? {} : { vagas: escolhida.vagas }),
    };
  });
  return { ...base, opcoes, falta: [], orientacao: ORIENTACAO_PRECO };
}
