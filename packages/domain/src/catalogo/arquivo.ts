// Leitura do arquivo de produto (C7): o formato do torre-bela-vista.json vira a carga que o import
// grava. Função pura: confere o arquivo inteiro e recusa com todos os problemas.
// O catálogo não tem status por item: item preenchido vale, e item em branco não tem resposta.
// O que falta confirmar fica fora do catálogo (no Torre Bela Vista, no mapa de ingestão).
import { normalizarCodigoAnuncio } from '../anuncios/index.ts';
import type { AssuntoReservado } from './reservado.ts';
import {
  EstagioObra,
  Exposicao,
  FormatoAtendimento,
  RegraRenda,
  StatusPerfilComprador,
  Indicacao,
  StatusProduto,
  TipoPolitica,
  UsoImovel,
  type TipoNota,
} from '../generated/prisma/enums.ts';

export interface FaixaRenda {
  codigo: string;
  rotuloCliente: string;
  deSm: number | null;
  ateSm: number | null;
  /** A faixa em reais, no lugar dos salários mínimos: é a do produto conduzido por modelo de atendimento. */
  deReais?: number | null;
  ateReais?: number | null;
  recusa?: true;
  /** No modelo de atendimento, quem responde esta faixa vai para o especialista. */
  levaAoEspecialista?: true;
}

/**
 * Formulário do produto, como o quiz: a mensagem pronta que o lead envia ao WhatsApp é reconhecida
 * por regra. Ela começa e termina com um texto fixo e traz no meio as respostas, separadas por
 * vírgula, na ordem em que o formulário as monta.
 */
export interface FormularioProduto {
  codigo: string;
  /** Uma mensagem por resultado do formulário. */
  mensagens: { resultado: string; inicio: string; fim: string; levaAoEspecialista?: true }[];
  /**
   * O que cada posição responde: um objetivo do modelo de atendimento, com o valor de cada trecho,
   * ou uma anotação, que fica gravada como veio e não é pergunta do agente.
   */
  respostas: { chave: string; anotacao: boolean; trechos: { texto: string; valor: string }[] }[];
}

export type InstrucoesPorPolitica = Partial<Record<TipoPolitica | 'geral', string>>;

export interface CargaProduto {
  tenant: { nome: string };
  produto: {
    codigo: string;
    nome: string;
    status: StatusProduto;
    /** A37: o que o produto permite na indicação. Sem o campo no arquivo, nenhum. */
    indicacao: Indicacao;
    /** A41: como o growth escreve o produto no nome da campanha. Vazio = anúncios sem vínculo automático. */
    codigoAnuncio: string | null;
    /** Código da definição que conduz o atendimento do produto. Vazio = atendimento sem modelo. */
    modeloAtendimento: string | null;
    descricao: string | null;
    endereco: string | null;
    bairro: string | null;
    cidade: string | null;
    uf: string | null;
    /** Onde a visita acontece, quando não é no endereço do produto. */
    enderecoVisita: string | null;
    fusoHorario: string;
    estagioObra: EstagioObra | null;
    rotuloAtendente: string | null;
    formatosAtendimento: FormatoAtendimento[];
    faixasRenda: FaixaRenda[];
    /** Os formulários cuja mensagem pronta o sistema reconhece. O lead que chega por um deles é deste produto. */
    formularios: FormularioProduto[];
    financiamentosAceitos: string[];
    regioesAtendidas: string[];
    prazoMaximoMeses: number | null;
    siteUrl: string | null;
    /** O que o agente sabe e não diz ao lead. */
    assuntosReservados: AssuntoReservado[];
  };
  tipologias: {
    codigo: string;
    nome: string;
    descricao: string | null;
    dormitorios: number;
    suites: number | null;
    /** Uma área só: planta com duas áreas são duas tipologias (A30). */
    areaM2: number | null;
    /** Código da categoria de unidade da tipologia (A29). Vazio = produto sem categorias por planta. */
    categoria: string | null;
    /** Vazio = a unidade existe, e o preço o atendente do produto confirma. */
    precoMin: number | null;
    precoMax: number | null;
    vagas: number | null;
    rendaMinima: number | null;
  }[];
  categorias: {
    codigo: string;
    rotuloCliente: string;
    tetoRendaSm: number | null;
    usosPermitidos: UsoImovel[];
    observacao: string | null;
  }[];
  politicas: {
    tipo: TipoPolitica;
    valor: Record<string, unknown>;
    textoCliente: string | null;
    exposicao: Exposicao;
    observacao: string | null;
  }[];
  notas: {
    tipo: TipoNota;
    tema: string | null;
    titulo: string;
    /** Vazio = o tema existe, mas não tem resposta: o agente diz que o especialista confirma. */
    texto: string;
    perguntaAntes: string | null;
    /** Dúvida frequente: o rótulo no botão, até 20 caracteres. */
    rotuloBotao: string | null;
    /** Dúvida frequente: o agente a oferece no convite. */
    oferecerNoConvite: boolean;
    /** Dúvida frequente: o limite da resposta. */
    naoDizer: string | null;
    /** Dúvida frequente: para quem ela faz mais sentido. */
    quandoOferecer: string | null;
    exposicao: Exposicao;
    tipologia: string | null;
    fonte: string | null;
  }[];
  janelas: { diaSemana: number; horaInicio: string; horaFim: string; duracaoSlotMin: number }[];
  personas: {
    codigo: string;
    nome: string;
    padrao: boolean;
    status: StatusPerfilComprador;
    /** A41: código da persona nos nomes de anúncio do growth ("P1"). */
    codigoAnuncio: string | null;
    hipotese: string | null;
    tom: string | null;
    emojisMaximo: number | null;
    anguloConexao: string | null;
    ganchoPadrao: string | null;
    descobrirAntesDoConvite: string[];
    regraRenda: RegraRenda | null;
    perguntasComplementares: string[];
    camposHandoffExtras: string[];
    armadilhas: string[];
    argumentosLocais: string[];
    exemplosFala: string[];
    tipologiasFoco: string[];
    categoriasElegiveis: string[];
    formatosAtendimento: FormatoAtendimento[];
    instrucoesPorPolitica: InstrucoesPorPolitica;
    rotuloAtendente: string | null;
  }[];
  anuncios: {
    sourceId: string;
    nome: string | null;
    persona: string | null;
    gancho: string | null;
    textoAnuncio: string | null;
    cta: string | null;
  }[];
}

export class ErroArquivoProduto extends Error {
  readonly problemas: string[];
  constructor(problemas: string[]) {
    super(`arquivo de produto inválido:\n- ${problemas.join('\n- ')}`);
    this.name = 'ErroArquivoProduto';
    this.problemas = problemas;
  }
}

/** Políticas no arquivo (camelCase) e no banco. */
const POLITICAS: Record<string, TipoPolitica> = {
  locacaoTemporada: 'locacao_temporada',
  composicaoRenda: 'composicao_renda',
  vagas: 'vagas',
  usosPermitidos: 'usos_permitidos',
};
const CAMPOS_DE_CONTROLE = new Set(['exposicao', 'textoCliente', 'observacao']);
const DIAS: Record<string, number> = { dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6 };
const MODOS: Record<string, string> = { a_pe: 'a pé', de_carro: 'de carro', de_metro: 'de metrô' };
const PERSONA_PADRAO = 'padrao';

/** Limite do rótulo de um botão de resposta do WhatsApp. */
export const LIMITE_ROTULO_BOTAO = 20;

type Obj = Record<string, unknown>;
const ehObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function lerArquivoProduto(arquivo: unknown): CargaProduto {
  const problemas: string[] = [];
  const raiz = ehObj(arquivo) ? arquivo : {};
  const p = ehObj(raiz.produto) ? raiz.produto : {};
  if (!ehObj(raiz.produto)) problemas.push('produto: ausente');

  const texto = (o: Obj, campo: string, onde: string, obrigatorio = false): string | null => {
    const v = o[campo];
    if (typeof v === 'string' && v.trim()) return v;
    if (v !== undefined && v !== null) problemas.push(`${onde}.${campo}: deve ser texto`);
    else if (obrigatorio) problemas.push(`${onde}.${campo}: obrigatório`);
    return null;
  };
  /** O código de anúncio é guardado normalizado, como o parser da convenção o lê (A41). */
  const codigoAnuncio = (o: Obj, onde: string): string | null => {
    const v = texto(o, 'codigoAnuncio', onde);
    return v ? normalizarCodigoAnuncio(v) : null;
  };
  /** Só o formato do código: se a definição existe, quem confere é quem lê os modelos, na subida. */
  const modeloAtendimento = (o: Obj): string | null => {
    const v = texto(o, 'modeloAtendimento', 'produto');
    if (v !== null && !/^[a-z][a-z0-9_]*$/.test(v)) {
      problemas.push(`produto.modeloAtendimento: ${JSON.stringify(v)} deve ter só minúsculas, números e sublinhado`);
      return null;
    }
    return v;
  };
  const numero = (o: Obj, campo: string, onde: string): number | null => {
    const v = o[campo];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (v !== undefined && v !== null) problemas.push(`${onde}.${campo}: deve ser número`);
    return null;
  };
  const textos = (v: unknown, onde: string): string[] => {
    if (v === undefined || v === null) return [];
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
    problemas.push(`${onde}: deve ser lista de textos`);
    return [];
  };
  const lista = (v: unknown, onde: string): Obj[] => {
    if (v === undefined || v === null) return [];
    if (Array.isArray(v) && v.every(ehObj)) return v;
    problemas.push(`${onde}: deve ser lista de objetos`);
    return [];
  };
  function valorDe<T extends string>(enumObj: Record<string, T>, v: unknown, onde: string): T | null {
    if (v === undefined || v === null) return null;
    if (typeof v === 'string' && v in enumObj) return enumObj[v]!;
    problemas.push(`${onde}: valor desconhecido ${JSON.stringify(v)}`);
    return null;
  }
  // Campos que saíram do formato: recusar evita carregar um arquivo antigo como se valesse tudo.
  const semCampo = (o: Obj, onde: string, campo = 'status') => {
    if (campo in o) problemas.push(`${onde}.${campo}: saiu do formato (item preenchido vale; em branco, sem resposta)`);
  };
  const exposicao = (v: unknown, onde: string, padrao: Exposicao): Exposicao =>
    valorDe(Exposicao, v, `${onde}.exposicao`) ?? padrao;
  const enums = <T extends string>(enumObj: Record<string, T>, v: unknown, onde: string): T[] =>
    textos(v, onde).flatMap((x, i) => valorDe(enumObj, x, `${onde}[${i}]`) ?? []);

  // Produto
  const endereco = ehObj(p.endereco) ? p.endereco : {};
  const regiao = texto(endereco, 'regiao', 'produto.endereco');
  const produto: CargaProduto['produto'] = {
    codigo: texto(p, 'codigo', 'produto', true) ?? '',
    nome: texto(p, 'nome', 'produto', true) ?? '',
    status: valorDe(StatusProduto, p.status, 'produto.status') ?? 'rascunho',
    indicacao: valorDe(Indicacao, p.indicacao, 'produto.indicacao') ?? 'nenhum',
    codigoAnuncio: codigoAnuncio(p, 'produto'),
    modeloAtendimento: modeloAtendimento(p),
    descricao: texto(p, 'descricao', 'produto'),
    endereco: texto(endereco, 'logradouro', 'produto.endereco'),
    bairro: texto(endereco, 'bairro', 'produto.endereco'),
    cidade: texto(endereco, 'cidade', 'produto.endereco'),
    uf: texto(endereco, 'uf', 'produto.endereco'),
    enderecoVisita: ehObj(p.janelaVisitas) ? texto(p.janelaVisitas, 'endereco', 'produto.janelaVisitas') : null,
    fusoHorario: texto(p, 'fusoHorario', 'produto') ?? 'America/Sao_Paulo',
    estagioObra: valorDe(EstagioObra, p.situacaoObra, 'produto.situacaoObra'),
    rotuloAtendente: texto(p, 'rotuloAtendente', 'produto'),
    formatosAtendimento: enums(FormatoAtendimento, p.formatosAtendimento, 'produto.formatosAtendimento'),
    faixasRenda: lista(p.faixasRenda, 'produto.faixasRenda').map((f, i) => lerFaixa(f, `produto.faixasRenda[${i}]`)),
    formularios: lista(p.formularios, 'produto.formularios').map((f, i) =>
      lerFormulario(f, `produto.formularios[${i}]`),
    ),
    financiamentosAceitos: textos(p.financiamentosAceitos, 'produto.financiamentosAceitos'),
    regioesAtendidas:
      p.regioesAtendidas !== undefined
        ? textos(p.regioesAtendidas, 'produto.regioesAtendidas')
        : regiao
          ? [regiao]
          : [],
    prazoMaximoMeses: numero(p, 'prazoMaximoMeses', 'produto'),
    siteUrl: texto(p, 'siteUrl', 'produto'),
    assuntosReservados: lista(p.assuntosReservados, 'produto.assuntosReservados').map((r, i) => {
      const onde = `produto.assuntosReservados[${i}]`;
      return {
        assunto: texto(r, 'assunto', onde, true) ?? '',
        saber: texto(r, 'saber', onde, true) ?? '',
        dizer: texto(r, 'dizer', onde, true) ?? '',
        termos: textos(r.termos, `${onde}.termos`),
      };
    }),
  };
  if (!produto.faixasRenda.length) problemas.push('produto.faixasRenda: obrigatório');
  // Saíram do produto com os modelos de atendimento: recusar evita carregar um arquivo antigo como se valesse.
  for (const campo of [
    'criteriosQualificacao',
    'precoPlantaExige',
    'rendaMinima',
    'perguntaPortao',
    'mensagensProntas',
  ]) {
    if (campo in p) problemas.push(`produto.${campo}: saiu do formato (a conduta vem do modelo de atendimento)`);
  }

  function lerFormulario(f: Obj, onde: string): FormularioProduto {
    const mensagens = lista(f.mensagens, `${onde}.mensagens`).map((m, i) => {
      const aqui = `${onde}.mensagens[${i}]`;
      if (m.levaAoEspecialista !== undefined && m.levaAoEspecialista !== true) {
        problemas.push(`${aqui}.levaAoEspecialista: use true ou tire o campo`);
      }
      return {
        resultado: texto(m, 'resultado', aqui, true) ?? '',
        inicio: texto(m, 'inicio', aqui, true) ?? '',
        fim: texto(m, 'fim', aqui, true) ?? '',
        ...(m.levaAoEspecialista === true ? { levaAoEspecialista: true as const } : {}),
      };
    });
    if (!mensagens.length) problemas.push(`${onde}.mensagens: obrigatório`);
    const respostas = lista(f.respostas, `${onde}.respostas`).map((r, i) => {
      const aqui = `${onde}.respostas[${i}]`;
      const objetivo = texto(r, 'objetivo', aqui);
      const anotacao = texto(r, 'anotacao', aqui);
      if ((objetivo === null) === (anotacao === null)) problemas.push(`${aqui}: informe objetivo ou anotacao`);
      const vistos = new Set<string>();
      const trechos = lista(r.trechos, `${aqui}.trechos`).map((t, j) => {
        const noTrecho = `${aqui}.trechos[${j}]`;
        const escrito = texto(t, 'texto', noTrecho, true) ?? '';
        if (vistos.has(escrito)) problemas.push(`${noTrecho}.texto: ${JSON.stringify(escrito)} repetido`);
        vistos.add(escrito);
        // Na anotação, o que fica gravado é o próprio trecho.
        const valor = anotacao !== null ? (texto(t, 'valor', noTrecho) ?? escrito) : texto(t, 'valor', noTrecho, true);
        return { texto: escrito, valor: valor ?? '' };
      });
      if (!trechos.length) problemas.push(`${aqui}.trechos: obrigatório`);
      return { chave: objetivo ?? anotacao ?? '', anotacao: anotacao !== null, trechos };
    });
    if (!respostas.length) problemas.push(`${onde}.respostas: obrigatório`);
    return { codigo: texto(f, 'codigo', onde, true) ?? '', mensagens, respostas };
  }

  function lerFaixa(f: Obj, onde: string): FaixaRenda {
    const base = {
      codigo: texto(f, 'codigo', onde, true) ?? '',
      rotuloCliente: texto(f, 'rotuloCliente', onde, true) ?? '',
    };
    if (f.levaAoEspecialista !== undefined && f.levaAoEspecialista !== true) {
      problemas.push(`${onde}.levaAoEspecialista: use true ou tire o campo`);
    }
    const marca = f.levaAoEspecialista === true ? { levaAoEspecialista: true as const } : {};
    if (f.recusa === true) return { ...base, deSm: null, ateSm: null, recusa: true, ...marca };
    const deSm = numero(f, 'deSm', onde);
    const ateSm = numero(f, 'ateSm', onde);
    if ('deReais' in f || 'ateReais' in f) {
      const deReais = numero(f, 'deReais', onde);
      const ateReais = numero(f, 'ateReais', onde);
      if (deSm !== null || ateSm !== null) problemas.push(`${onde}: use salários mínimos ou reais, não os dois`);
      if (deReais === null) problemas.push(`${onde}.deReais: obrigatório`);
      if (deReais !== null && ateReais !== null && ateReais <= deReais) {
        problemas.push(`${onde}: ateReais deve ser maior que deReais`);
      }
      return { ...base, deSm: null, ateSm: null, deReais, ateReais, ...marca };
    }
    if (deSm === null) problemas.push(`${onde}.deSm: obrigatório (ou recusa: true)`);
    if (deSm !== null && ateSm !== null && ateSm <= deSm) problemas.push(`${onde}: ateSm deve ser maior que deSm`);
    return { ...base, deSm, ateSm, ...marca };
  }

  // Tipologias e categorias
  const tipologias = lista(p.tipologias, 'produto.tipologias').map((t, i) => {
    const onde = `produto.tipologias[${i}]`;
    // Uma área só por tipologia (A30).
    for (const campo of ['areaMinM2', 'areaMaxM2', 'areaPrivativaM2']) {
      if (campo in t) problemas.push(`${onde}.${campo}: saiu do formato (use areaM2, uma tipologia por área)`);
    }
    const dormitorios = numero(t, 'dormitorios', onde);
    if (dormitorios === null) problemas.push(`${onde}.dormitorios: obrigatório`);
    const observacoes = textos(t.observacoes, `${onde}.observacoes`);
    return {
      codigo: texto(t, 'codigo', onde, true) ?? '',
      nome: texto(t, 'nome', onde, true) ?? '',
      descricao: texto(t, 'descricao', onde) ?? (observacoes.length ? observacoes.join(' ') : null),
      dormitorios: dormitorios ?? 0,
      suites: numero(t, 'suites', onde),
      areaM2: numero(t, 'areaM2', onde),
      categoria: texto(t, 'categoria', onde),
      precoMin: numero(t, 'precoMin', onde),
      precoMax: numero(t, 'precoMax', onde),
      vagas: numero(t, 'vagas', onde),
      rendaMinima: numero(t, 'rendaMinima', onde),
    };
  });
  const categorias = lista(p.categoriasUnidade, 'produto.categoriasUnidade').map((c, i) => {
    const onde = `produto.categoriasUnidade[${i}]`;
    semCampo(c, onde, 'statusUsos');
    if ('precoMin' in c) problemas.push(`${onde}.precoMin: saiu do formato (o preço fica na tipologia)`);
    return {
      codigo: texto(c, 'codigoInterno', onde, true) ?? '',
      rotuloCliente: texto(c, 'rotuloCliente', onde, true) ?? '',
      tetoRendaSm: numero(c, 'tetoRendaSalariosMinimos', onde),
      usosPermitidos: enums(UsoImovel, c.usosPermitidos, `${onde}.usosPermitidos`),
      observacao: texto(c, 'observacao', onde),
    };
  });
  for (const [i, t] of tipologias.entries()) {
    if (t.categoria && !categorias.some((c) => c.codigo === t.categoria)) {
      problemas.push(`produto.tipologias[${i}].categoria: categoria ${t.categoria} não existe`);
    }
  }
  // O foco da persona e o interesse do lead são pela planta, que é o nome da tipologia.
  const plantas = new Set(tipologias.map((t) => t.nome));
  const codigosTipologia = new Set(tipologias.map((t) => t.codigo));
  const codigosCategoria = new Set(categorias.map((c) => c.codigo));
  repetidos(
    tipologias.map((t) => t.codigo),
    'produto.tipologias',
  );
  repetidos(
    categorias.map((c) => c.codigo),
    'produto.categoriasUnidade',
  );

  // Políticas
  const politicasArq = ehObj(p.politicas) ? p.politicas : {};
  const politicas = Object.entries(politicasArq).flatMap(([chave, v]) => {
    const onde = `produto.politicas.${chave}`;
    const tipo = POLITICAS[chave];
    if (!tipo) {
      problemas.push(`${onde}: política desconhecida`);
      return [];
    }
    if (!ehObj(v)) {
      problemas.push(`${onde}: deve ser objeto`);
      return [];
    }
    semCampo(v, onde);
    return [
      {
        tipo,
        valor: Object.fromEntries(Object.entries(v).filter(([k]) => !CAMPOS_DE_CONTROLE.has(k))),
        textoCliente: texto(v, 'textoCliente', onde),
        exposicao: exposicao(v.exposicao, onde, 'reativo'),
        observacao: texto(v, 'observacao', onde),
      },
    ];
  });

  // Notas
  const notas: CargaProduto['notas'] = [];
  const nota = (
    n: Partial<CargaProduto['notas'][number]> & Pick<CargaProduto['notas'][number], 'tipo' | 'titulo' | 'texto'>,
  ) =>
    notas.push({
      tema: null,
      perguntaAntes: null,
      rotuloBotao: null,
      oferecerNoConvite: false,
      naoDizer: null,
      quandoOferecer: null,
      exposicao: 'reativo',
      tipologia: null,
      fonte: null,
      ...n,
    });

  lista(p.fatos, 'produto.fatos').forEach((f, i) => {
    const onde = `produto.fatos[${i}]`;
    const tipologia = texto(f, 'tipologia', onde);
    if (tipologia && !codigosTipologia.has(tipologia)) problemas.push(`${onde}.tipologia: ${tipologia} não existe`);
    semCampo(f, onde);
    // Fato sem texto: o agente sabe que o tema existe e que o especialista confirma.
    nota({
      tipo: 'fato',
      tema: texto(f, 'tema', onde),
      titulo: texto(f, 'id', onde, true) ?? '',
      texto: texto(f, 'texto', onde) ?? '',
      exposicao: exposicao(f.exposicao, onde, 'reativo'),
      tipologia,
      fonte: texto(f, 'fonte', onde),
    });
  });
  lista(p.objecoes, 'produto.objecoes').forEach((o, i) => {
    const onde = `produto.objecoes[${i}]`;
    const tema = texto(o, 'tema', onde, true) ?? '';
    semCampo(o, onde);
    semCampo(o, onde, 'fatosUsados');
    // Dúvida frequente: a objeção que o agente oferece no convite, pelo rótulo do botão.
    const rotuloBotao = texto(o, 'rotuloBotao', onde);
    const oferecerNoConvite = o.oferecerNoConvite === true;
    if (o.oferecerNoConvite !== undefined && typeof o.oferecerNoConvite !== 'boolean') {
      problemas.push(`${onde}.oferecerNoConvite: deve ser true ou false`);
    }
    if (rotuloBotao && [...rotuloBotao].length > LIMITE_ROTULO_BOTAO) {
      problemas.push(`${onde}.rotuloBotao: até ${LIMITE_ROTULO_BOTAO} caracteres, o limite do botão do WhatsApp`);
    }
    if (oferecerNoConvite && !rotuloBotao)
      problemas.push(`${onde}: a dúvida oferecida no convite precisa de rotuloBotao`);
    if (oferecerNoConvite && !texto(o, 'respostaAprovada', onde)) {
      problemas.push(`${onde}: a dúvida oferecida no convite precisa de respostaAprovada`);
    }
    // Objeção sem resposta é gravada vazia: o agente não improvisa, e a lacuna fica visível.
    nota({
      tipo: 'objecao',
      tema,
      titulo: tema,
      texto: texto(o, 'respostaAprovada', onde) ?? '',
      perguntaAntes: texto(o, 'perguntaAntes', onde),
      rotuloBotao,
      oferecerNoConvite,
      naoDizer: texto(o, 'naoDizer', onde),
      quandoOferecer: texto(o, 'quandoOferecer', onde),
      exposicao: exposicao(o.exposicao, onde, 'reativo'),
    });
  });
  lista(p.pontosReferencia, 'produto.pontosReferencia').forEach((r, i) => {
    const onde = `produto.pontosReferencia[${i}]`;
    const nome = texto(r, 'nome', onde, true) ?? '';
    const distancia = numero(r, 'distanciaM', onde);
    const minutos = numero(r, 'minutos', onde);
    const endereco = texto(r, 'endereco', onde);
    const modo = typeof r.modo === 'string' ? (MODOS[r.modo] ?? r.modo.replaceAll('_', ' ')) : null;
    semCampo(r, onde);
    nota({
      tipo: 'fato',
      tema: 'localizacao',
      titulo: nome,
      texto:
        [
          nome,
          endereco,
          distancia !== null ? `a ${distancia} m${modo ? ` ${modo}` : ''}` : null,
          // Sem a distância, o modo acompanha os minutos.
          minutos !== null ? `cerca de ${minutos} minutos${distancia === null && modo ? ` ${modo}` : ''}` : null,
        ]
          .filter(Boolean)
          .join(', ') + '.',
      exposicao: exposicao(r.exposicao, onde, 'proativo'),
    });
  });
  if (ehObj(p.lazerEServicos)) {
    const l = p.lazerEServicos;
    const itens = textos(l.itens, 'produto.lazerEServicos.itens');
    semCampo(l, 'produto.lazerEServicos');
    if (itens.length) {
      nota({
        tipo: 'diferencial',
        tema: 'lazer',
        titulo: 'lazer_e_servicos',
        texto: `Lazer e serviços: ${itens.join(', ')}.`,
        exposicao: exposicao(l.exposicao, 'produto.lazerEServicos', 'proativo'),
      });
    }
  }
  if (ehObj(p.precoAPartirDe)) {
    const pr = p.precoAPartirDe;
    const valor = numero(pr, 'valor', 'produto.precoAPartirDe');
    semCampo(pr, 'produto.precoAPartirDe');
    if (valor !== null) {
      nota({
        tipo: 'fato',
        tema: 'preco',
        titulo: 'preco_a_partir_de',
        texto: `A partir de ${valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`,
        exposicao: exposicao(pr.exposicao, 'produto.precoAPartirDe', 'proativo'),
      });
    }
  }
  semCampo(p, 'produto', 'pendencias');

  // Janelas de visita: uma linha por dia, em hora local do produto (A7).
  const janelas: CargaProduto['janelas'] = [];
  if (ehObj(p.janelaVisitas)) {
    const j = p.janelaVisitas;
    const onde = 'produto.janelaVisitas';
    const hora = (campo: string) => {
      const v = texto(j, campo, onde, true);
      if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) problemas.push(`${onde}.${campo}: use HH:MM`);
      return v ?? '00:00';
    };
    const horaInicio = hora('inicio');
    const horaFim = hora('fim');
    if (horaFim <= horaInicio) problemas.push(`${onde}: fim deve ser depois do início`);
    const duracaoSlotMin = numero(j, 'duracaoSlotMin', onde) ?? 60;
    textos(j.diasSemana, `${onde}.diasSemana`).forEach((d, i) => {
      const dia = DIAS[d];
      if (dia === undefined) problemas.push(`${onde}.diasSemana[${i}]: dia desconhecido ${d}`);
      else janelas.push({ diaSemana: dia, horaInicio, horaFim, duracaoSlotMin });
    });
    const local = texto(j, 'local', onde);
    semCampo(j, onde);
    if (ehObj(j.duracaoVisita)) semCampo(j.duracaoVisita, `${onde}.duracaoVisita`);
    const duracao = ehObj(j.duracaoVisita) ? numero(j.duracaoVisita, 'minutos', `${onde}.duracaoVisita`) : null;
    if (local || duracao) {
      const partes = [
        local ? `A visita é feita ${local}` : 'A visita',
        duracao ? `${local ? ' e' : ''} dura cerca de ${duracao} minutos` : '',
      ];
      nota({
        tipo: 'fato',
        tema: 'visita',
        titulo: 'local_e_duracao_da_visita',
        texto: `${partes.join('')}.`,
        exposicao: 'proativo',
      });
    }
  }

  // Personas
  const lerPersona = (x: Obj, onde: string, padrao: boolean): CargaProduto['personas'][number] => {
    const tipologiasFoco = textos(x.tipologiasFoco, `${onde}.tipologiasFoco`);
    const categoriasElegiveis = textos(x.categoriasElegiveis, `${onde}.categoriasElegiveis`);
    for (const t of tipologiasFoco) {
      if (!plantas.has(t)) problemas.push(`${onde}.tipologiasFoco: planta ${t} não existe`);
    }
    for (const c of categoriasElegiveis) {
      if (!codigosCategoria.has(c)) problemas.push(`${onde}.categoriasElegiveis: categoria ${c} não existe`);
    }
    const instrucoesPorPolitica: InstrucoesPorPolitica = {};
    textos(x.instrucoesPorPolitica, `${onde}.instrucoesPorPolitica`).forEach((linha) => {
      const m = /^(\w+):\s*(.+)$/s.exec(linha);
      const tipo = m ? POLITICAS[m[1]!] : undefined;
      const chave = tipo ?? 'geral';
      const valor = tipo ? m![2]! : linha;
      instrucoesPorPolitica[chave] = instrucoesPorPolitica[chave] ? `${instrucoesPorPolitica[chave]}\n${valor}` : valor;
    });
    const emojis = ehObj(x.emojis) ? numero(x.emojis, 'maximoPorMensagem', `${onde}.emojis`) : null;
    return {
      codigo: padrao ? PERSONA_PADRAO : (texto(x, 'id', onde, true) ?? ''),
      nome: padrao ? 'Persona padrão' : (texto(x, 'nome', onde, true) ?? ''),
      padrao,
      status: padrao ? 'ativa' : (valorDe(StatusPerfilComprador, x.status, `${onde}.status`) ?? 'ativa'),
      codigoAnuncio: padrao ? null : codigoAnuncio(x, onde),
      hipotese: texto(x, padrao ? 'descricao' : 'hipotese', onde),
      tom: texto(x, 'tom', onde),
      emojisMaximo: emojis,
      anguloConexao: texto(x, 'anguloConexao', onde),
      ganchoPadrao: texto(x, 'ganchoPadrao', onde),
      descobrirAntesDoConvite: textos(x.descobrirAntesDoConvite, `${onde}.descobrirAntesDoConvite`),
      regraRenda: valorDe(RegraRenda, x.regraRenda, `${onde}.regraRenda`),
      perguntasComplementares: textos(x.perguntasComplementares, `${onde}.perguntasComplementares`),
      camposHandoffExtras: textos(x.camposHandoffExtras, `${onde}.camposHandoffExtras`),
      armadilhas: textos(x.armadilhas, `${onde}.armadilhas`),
      argumentosLocais: textos(x.argumentosLocais, `${onde}.argumentosLocais`),
      exemplosFala: textos(x.exemplosFala, `${onde}.exemplosFala`),
      tipologiasFoco,
      categoriasElegiveis,
      formatosAtendimento: enums(FormatoAtendimento, x.formatosAtendimento, `${onde}.formatosAtendimento`),
      instrucoesPorPolitica,
      rotuloAtendente: texto(x, 'rotuloAtendente', onde),
    };
  };
  const personas = lista(raiz.personas, 'personas').map((x, i) => lerPersona(x, `personas[${i}]`, false));
  if (ehObj(raiz.personaPadrao)) personas.push(lerPersona(raiz.personaPadrao, 'personaPadrao', true));
  else problemas.push('personaPadrao: obrigatória');
  repetidos(
    personas.map((x) => x.codigo),
    'personas',
  );
  repetidos(
    personas.flatMap((x) => x.codigoAnuncio ?? []),
    'personas.codigoAnuncio',
  );
  const codigosPersona = new Set(personas.map((x) => x.codigo));

  // Anúncios: sem persona, o anúncio usa a persona padrão do produto (A20).
  const anunciosArq = ehObj(raiz.anuncios) ? raiz.anuncios : {};
  const anuncios = lista(anunciosArq.lista, 'anuncios.lista').map((a, i) => {
    const onde = `anuncios.lista[${i}]`;
    const persona = texto(a, 'persona', onde);
    if (persona && !codigosPersona.has(persona)) problemas.push(`${onde}.persona: persona ${persona} não existe`);
    return {
      sourceId: texto(a, 'sourceId', onde, true) ?? '',
      nome: texto(a, 'nome', onde),
      persona: persona === PERSONA_PADRAO ? null : persona,
      gancho: texto(a, 'gancho', onde),
      textoAnuncio: texto(a, 'textoAnuncio', onde),
      cta: texto(a, 'cta', onde),
    };
  });
  repetidos(
    anuncios.map((a) => a.sourceId),
    'anuncios.lista',
  );

  function repetidos(codigos: string[], onde: string) {
    const vistos = new Set<string>();
    for (const c of codigos) {
      if (vistos.has(c)) problemas.push(`${onde}: código repetido ${c}`);
      vistos.add(c);
    }
  }

  // Um assunto tem um tema só: o tema de um fato ou objeção que é o assunto de uma política usa o
  // nome dela. Com dois nomes, a resposta mudava conforme o que o modelo escolhia consultar.
  const radical = (tema: string) =>
    tema
      .toLowerCase()
      .split('_')
      .filter((x) => !['de', 'da', 'do', 'permitida', 'permitido', 'permitidas', 'permitidos'].includes(x))
      .map((x) => x.replace(/s$/, ''))
      .sort()
      .join('_');
  const tiposDePolitica = politicas.map((x) => x.tipo as string);
  for (const tema of new Set(notas.flatMap((n) => (n.tema ? [n.tema] : [])))) {
    const politica = tiposDePolitica.find((t) => t !== tema && radical(t) === radical(tema));
    if (politica) problemas.push(`produto: tema ${tema} é o mesmo assunto da política ${politica}: use ${politica}`);
  }

  const tenant = { nome: texto(p, 'incorporadora', 'produto', true) ?? '' };
  if (problemas.length) throw new ErroArquivoProduto(problemas);
  return { tenant, produto, tipologias, categorias, politicas, notas, janelas, personas, anuncios };
}
