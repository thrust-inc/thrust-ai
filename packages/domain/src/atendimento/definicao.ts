// Definição de um modelo de atendimento: um arquivo por público, numa pasta de modelos.
// Função pura na leitura do arquivo: confere tudo e recusa com todos os problemas, como o arquivo
// de produto. As seções são as do plano (docs/plan/modelos-de-atendimento.md); as que ainda não
// têm quem as consuma (entradas prontas) entram com a etapa delas.
// A versão não é um nome manual: é o início do hash que o git dá ao arquivo (git hash-object),
// então muda sozinha com o texto.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { FaixaRenda } from '../catalogo/index.ts';
import { TOOLS_DO_AGENTE, type NomeTool } from '../visitas/index.ts';

export interface OpcaoObjetivo {
  /** O que fica gravado como resposta. */
  valor: string;
  /** O que o lead lê. */
  rotulo: string;
  /** Motivo da passagem ao especialista que esta resposta dispara. Vazio = a conversa segue. */
  passagem: string | null;
}

/** O que o DOMAIN faz com a resposta além de guardar. `nome`: é como o lead quer ser chamado. */
export const PAPEIS_DE_OBJETIVO = ['nome'] as const;
export type PapelObjetivo = (typeof PAPEIS_DE_OBJETIVO)[number];

export interface Objetivo {
  /** Identifica a resposta na conversa. Não muda quando a ordem ou o texto mudam. */
  chave: string;
  /** O que o agente precisa saber do lead. */
  dado: string;
  /** Exemplo de tom, e não texto literal. */
  falaExemplo: string | null;
  /** O que o agente faz em volta da pergunta: o que contar depois da resposta, o que não supor. */
  orientacao: string | null;
  papel: PapelObjetivo | null;
  /** Vazio = resposta livre. Com opções do produto, só ficam preenchidas na definição resolvida. */
  opcoes: OpcaoObjetivo[];
  /** As opções vêm do produto, e não da definição. */
  opcoesDoProduto: OpcoesDoProduto | null;
  /** O lead pode responder algo fora das opções, e o valor é registrado como veio. */
  aceitaOutraResposta: boolean;
}

/** De onde, no produto, saem as opções de um objetivo. */
export const FONTES_DE_OPCOES = ['faixasRenda', 'duvidasFrequentes'] as const;
export interface OpcoesDoProduto {
  fonte: (typeof FONTES_DE_OPCOES)[number];
  /** Motivo da passagem para a opção que o produto marca como a que leva ao especialista. */
  passagem: string | null;
}

/** O alvo não acontece antes de os objetivos de `depoisDe` estarem respondidos. */
export type Trava =
  | { alvo: 'objetivo'; objetivo: string; depoisDe: string[] }
  | { alvo: 'ferramenta'; ferramenta: NomeTool; depoisDe: string[] };

/** Um motivo pelo qual a conversa vai para o especialista. */
export interface Passagem {
  motivo: string;
  /** O que a equipe lê no painel. */
  descricao: string;
  /** A situação em que o agente decide passar. Vazio = só o DOMAIN dispara, por resposta ou conclusão. */
  quando: string | null;
  /** Exemplo de tom para a mensagem da passagem. */
  fala: string | null;
}

/** Conduta numa situação comum: objeção, dúvida ou desvio do roteiro. */
export interface Orientacao {
  situacao: string;
  conduta: string;
  falaExemplo: string | null;
}

export interface IdentidadeAgente {
  /** Como o agente se apresenta. */
  nome: string;
  tom: string;
  /** Quão direto o agente é ao pedir informação. */
  ritmo: string;
  maximoEmojis: number | null;
}

/** Conferências do texto antes do envio. */
export interface ValidadoresDeSaida {
  maximoEmojis: number | null;
  /** Palavras que o agente não escreve, comparadas inteiras, sem acento e sem caixa. */
  palavrasProibidas: string[];
}

/** O agente pergunta quando o lead pode ir e passa a conversa: quem marca a visita é o especialista. */
export interface Agendamento {
  /** O motivo da passagem que pede o horário. */
  passagem: string;
  /** Os objetivos cujas respostas dizem quando o lead pode ir, para o especialista ler ao marcar. */
  preferencia: string[];
}

/** Os momentos em que o agente lembra o lead da visita marcada. */
export const MOMENTOS_DE_LEMBRETE = ['vespera', 'duas_horas_antes'] as const;
export type MomentoDeLembrete = (typeof MOMENTOS_DE_LEMBRETE)[number];

/** O que o agente diz num lembrete da visita. Quando o lembrete sai, quem decide é o Agendador. */
export interface Lembrete {
  quando: MomentoDeLembrete;
  orientacao: string;
  falaExemplo: string | null;
}

/** O que o corretor recebe sobre o lead antes da visita: respostas de objetivos, cada uma com o seu rótulo. */
export interface ResumoDaVisitaDefinido {
  /** A chave é a de um objetivo ou a de uma anotação, que chega por formulário e o agente não pergunta. */
  campos: { chave: string; rotulo: string }[];
  /** O que o lead vai fazer na visita. */
  objetivoDaVisita: string;
}

export interface DefinicaoModelo {
  codigo: string;
  nome: string;
  agente: IdentidadeAgente;
  /** Na ordem em que o agente conduz. */
  objetivos: Objetivo[];
  /** As ferramentas que o agente usa neste modelo. */
  ferramentas: NomeTool[];
  travas: Trava[];
  passagens: Passagem[];
  /** Motivo da passagem quando todos os objetivos estão respondidos. Vazio = a conversa segue com o agente. */
  aoConcluir: string | null;
  /** Objetivos que, respondidos sem levar ao especialista, fazem o lead qualificado. Vazio = o modelo não qualifica. */
  qualificacao: string[];
  orientacoes: Orientacao[];
  /** O que o agente nunca diz ou faz. */
  regrasDeConteudo: string[];
  validadores: ValidadoresDeSaida;
  /**
   * A conduta com quem chega pela mensagem pronta de um formulário do produto, com parte das
   * respostas já registradas. Quais formulários existem e o que cada um responde é do produto.
   */
  formulario: { orientacao: string } | null;
  /** Vazio = neste modelo ninguém da equipe marca visita a pedido do agente. */
  agendamento: Agendamento | null;
  lembretes: Lembrete[];
  /** Vazio = o modelo não manda resumo ao corretor. */
  resumoDaVisita: ResumoDaVisitaDefinido | null;
}

export interface ModeloDeAtendimento {
  definicao: DefinicaoModelo;
  /** `<codigo>@<7 caracteres do hash do arquivo>`. */
  versao: string;
}

export class ErroDefinicaoModelo extends Error {
  readonly problemas: string[];
  constructor(problemas: string[], arquivo?: string) {
    super(`definição de modelo de atendimento inválida${arquivo ? ` (${arquivo})` : ''}:\n- ${problemas.join('\n- ')}`);
    this.name = 'ErroDefinicaoModelo';
    this.problemas = problemas;
  }
}

const IDENTIFICADOR = /^[a-z][a-z0-9_]*$/;
/** As opções de um objetivo precisam caber numa lista do WhatsApp: até 10 itens de até 24 caracteres. */
const LIMITE_DE_OPCOES = 10;
const LIMITE_ROTULO_OPCAO = 24;
const FERRAMENTA_DE_RESPOSTA: NomeTool = 'responder';

type Obj = Record<string, unknown>;
const ehObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const aspas = (v: unknown) => JSON.stringify(v);

export function lerDefinicaoModelo(arquivo: unknown): DefinicaoModelo {
  const problemas: string[] = [];
  const raiz = ehObj(arquivo) ? arquivo : {};
  if (!ehObj(arquivo)) problemas.push('arquivo: deve ser um objeto');

  const texto = (o: Obj, campo: string, onde: string, obrigatorio = false): string | null => {
    const v = o[campo];
    if (typeof v === 'string' && v.trim()) return v;
    if (v !== undefined && v !== null) problemas.push(`${onde}${campo}: deve ser texto`);
    else if (obrigatorio) problemas.push(`${onde}${campo}: obrigatório`);
    return null;
  };
  const identificador = (o: Obj, campo: string, onde: string): string => {
    const v = texto(o, campo, onde, true);
    if (v !== null && !IDENTIFICADOR.test(v)) {
      problemas.push(`${onde}${campo}: ${aspas(v)} deve ter só minúsculas, números e sublinhado`);
    }
    return v ?? '';
  };
  const lista = (v: unknown, onde: string): Obj[] => {
    if (v === undefined || v === null) return [];
    if (Array.isArray(v) && v.every(ehObj)) return v;
    problemas.push(`${onde}: deve ser lista de objetos`);
    return [];
  };
  const textos = (v: unknown, onde: string): string[] => {
    if (v === undefined || v === null) return [];
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
    problemas.push(`${onde}: deve ser lista de textos`);
    return [];
  };

  const booleano = (o: Obj, campo: string, onde: string): boolean => {
    const v = o[campo];
    if (v !== undefined && v !== null && typeof v !== 'boolean')
      problemas.push(`${onde}${campo}: deve ser true ou false`);
    return v === true;
  };
  const inteiro = (o: Obj, campo: string, onde: string): number | null => {
    const v = o[campo];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return v;
    if (v !== undefined && v !== null) problemas.push(`${onde}${campo}: deve ser um inteiro`);
    return null;
  };

  const codigo = identificador(raiz, 'codigo', '');
  const nome = texto(raiz, 'nome', '', true) ?? '';

  if (!ehObj(raiz.agente)) problemas.push('agente: obrigatório');
  const a = ehObj(raiz.agente) ? raiz.agente : {};
  const agente: IdentidadeAgente = ehObj(raiz.agente)
    ? {
        nome: texto(a, 'nome', 'agente.', true) ?? '',
        tom: texto(a, 'tom', 'agente.', true) ?? '',
        ritmo: texto(a, 'ritmo', 'agente.', true) ?? '',
        maximoEmojis: inteiro(a, 'maximoEmojis', 'agente.'),
      }
    : { nome: '', tom: '', ritmo: '', maximoEmojis: null };

  const motivos = new Set<string>();
  const passagens = lista(raiz.passagens, 'passagens').map((x, i): Passagem => {
    const onde = `passagens[${i}].`;
    const motivo = identificador(x, 'motivo', onde);
    if (motivo && motivos.has(motivo)) problemas.push(`${onde}motivo: ${aspas(motivo)} repetido`);
    motivos.add(motivo);
    return {
      motivo,
      descricao: texto(x, 'descricao', onde, true) ?? '',
      quando: texto(x, 'quando', onde),
      fala: texto(x, 'fala', onde),
    };
  });
  const passagemDe = (o: Obj, campo: string, onde: string): string | null => {
    const v = texto(o, campo, onde);
    if (v !== null && !motivos.has(v)) {
      problemas.push(`${onde}${campo}: ${aspas(v)} não é passagem da definição`);
      return null;
    }
    return v;
  };

  const chaves = new Set<string>();
  const objetivos = lista(raiz.objetivos, 'objetivos').map((o, i): Objetivo => {
    const onde = `objetivos[${i}].`;
    const chave = identificador(o, 'chave', onde);
    if (chave && chaves.has(chave)) problemas.push(`${onde}chave: ${aspas(chave)} repetida`);
    chaves.add(chave);
    const valores = new Set<string>();
    const opcoes = lista(o.opcoes, `${onde}opcoes`).map((x, j): OpcaoObjetivo => {
      const ondeOpcao = `${onde}opcoes[${j}].`;
      const valor = identificador(x, 'valor', ondeOpcao);
      if (valor && valores.has(valor)) problemas.push(`${ondeOpcao}valor: ${aspas(valor)} repetido`);
      valores.add(valor);
      const rotulo = texto(x, 'rotulo', ondeOpcao, true) ?? '';
      if ([...rotulo].length > LIMITE_ROTULO_OPCAO) {
        problemas.push(
          `${ondeOpcao}rotulo: até ${LIMITE_ROTULO_OPCAO} caracteres, o limite do item de lista do WhatsApp`,
        );
      }
      return {
        valor,
        rotulo,
        passagem: passagemDe(x, 'passagem', ondeOpcao),
      };
    });
    if (opcoes.length > LIMITE_DE_OPCOES) {
      problemas.push(`${onde}opcoes: até ${LIMITE_DE_OPCOES}, o limite da lista do WhatsApp`);
    }
    const papel = texto(o, 'papel', onde);
    if (papel !== null && !(PAPEIS_DE_OBJETIVO as readonly string[]).includes(papel)) {
      problemas.push(`${onde}papel: valor desconhecido ${aspas(papel)}`);
    }
    let opcoesDoProduto: OpcoesDoProduto | null = null;
    if (ehObj(o.opcoesDoProduto)) {
      const ondeFonte = `${onde}opcoesDoProduto.`;
      const fonte = texto(o.opcoesDoProduto, 'fonte', ondeFonte, true);
      const passagem = passagemDe(o.opcoesDoProduto, 'passagem', ondeFonte);
      if (fonte !== null && !(FONTES_DE_OPCOES as readonly string[]).includes(fonte)) {
        problemas.push(`${ondeFonte}fonte: valor desconhecido ${aspas(fonte)}`);
      } else if (fonte !== null) {
        opcoesDoProduto = { fonte: fonte as OpcoesDoProduto['fonte'], passagem };
      }
      if (opcoes.length) problemas.push(`${onde.slice(0, -1)}: informe opcoes ou opcoesDoProduto, não os dois`);
    } else if (o.opcoesDoProduto !== undefined && o.opcoesDoProduto !== null) {
      problemas.push(`${onde}opcoesDoProduto: deve ser um objeto`);
    }
    return {
      chave,
      dado: texto(o, 'dado', onde, true) ?? '',
      falaExemplo: texto(o, 'falaExemplo', onde),
      orientacao: texto(o, 'orientacao', onde),
      papel: (PAPEIS_DE_OBJETIVO as readonly string[]).includes(papel ?? '') ? (papel as PapelObjetivo) : null,
      opcoes,
      opcoesDoProduto,
      aceitaOutraResposta: booleano(o, 'aceitaOutraResposta', onde),
    };
  });
  if (!objetivos.length) problemas.push('objetivos: pelo menos um');
  const posicao = new Map(objetivos.map((o, i) => [o.chave, i]));

  const conhecidas = new Set<string>(TOOLS_DO_AGENTE);
  const ferramentas = textos(raiz.ferramentas, 'ferramentas').flatMap((f, i): NomeTool[] => {
    if (conhecidas.has(f)) return [f as NomeTool];
    problemas.push(`ferramentas[${i}]: ferramenta desconhecida ${aspas(f)}`);
    return [];
  });
  if (!ferramentas.includes(FERRAMENTA_DE_RESPOSTA)) {
    problemas.push(`ferramentas: falta ${aspas(FERRAMENTA_DE_RESPOSTA)}`);
  }

  const travas = lista(raiz.travas, 'travas').flatMap((t, i): Trava[] => {
    const onde = `travas[${i}]`;
    const objetivo = texto(t, 'objetivo', `${onde}.`);
    const ferramenta = texto(t, 'ferramenta', `${onde}.`);
    const depoisDe = textos(t.depoisDe, `${onde}.depoisDe`);
    if (!depoisDe.length) problemas.push(`${onde}.depoisDe: pelo menos um objetivo`);
    if ((objetivo === null) === (ferramenta === null)) {
      problemas.push(`${onde}: informe objetivo ou ferramenta, um dos dois`);
      return [];
    }
    let valida = true;
    if (objetivo !== null && !posicao.has(objetivo)) {
      problemas.push(`${onde}.objetivo: ${aspas(objetivo)} não é objetivo da definição`);
      valida = false;
    }
    if (ferramenta !== null && !ferramentas.includes(ferramenta as NomeTool)) {
      problemas.push(`${onde}.ferramenta: ${aspas(ferramenta)} não está nas ferramentas da definição`);
      valida = false;
    }
    depoisDe.forEach((chave, j) => {
      if (!posicao.has(chave)) {
        problemas.push(`${onde}.depoisDe[${j}]: ${aspas(chave)} não é objetivo da definição`);
      } else if (valida && objetivo !== null && posicao.get(chave)! >= posicao.get(objetivo)!) {
        // Sem isso, o primeiro objetivo pendente poderia estar travado, e a conversa não andaria.
        problemas.push(
          `${onde}.depoisDe[${j}]: ${aspas(chave)} não vem antes de ${aspas(objetivo)} na ordem dos objetivos`,
        );
      }
    });
    if (!valida) return [];
    return objetivo !== null
      ? [{ alvo: 'objetivo', objetivo, depoisDe }]
      : [{ alvo: 'ferramenta', ferramenta: ferramenta as NomeTool, depoisDe }];
  });

  const aoConcluir = ehObj(raiz.aoConcluir) ? passagemDe(raiz.aoConcluir, 'passagem', 'aoConcluir.') : null;
  if (raiz.aoConcluir !== undefined && raiz.aoConcluir !== null && !ehObj(raiz.aoConcluir)) {
    problemas.push('aoConcluir: deve ser um objeto');
  }

  const q = ehObj(raiz.qualificacao) ? raiz.qualificacao : {};
  const qualificacao = textos(q.objetivos, 'qualificacao.objetivos').filter((chave, i) => {
    if (posicao.has(chave)) return true;
    problemas.push(`qualificacao.objetivos[${i}]: ${aspas(chave)} não é objetivo da definição`);
    return false;
  });

  const orientacoes = lista(raiz.orientacoes, 'orientacoes').map((x, i): Orientacao => {
    const onde = `orientacoes[${i}].`;
    return {
      situacao: texto(x, 'situacao', onde, true) ?? '',
      conduta: texto(x, 'conduta', onde, true) ?? '',
      falaExemplo: texto(x, 'falaExemplo', onde),
    };
  });
  const regrasDeConteudo = textos(raiz.regrasDeConteudo, 'regrasDeConteudo');
  const v = ehObj(raiz.validadores) ? raiz.validadores : {};
  const validadores: ValidadoresDeSaida = {
    maximoEmojis: inteiro(v, 'maximoEmojis', 'validadores.'),
    palavrasProibidas: textos(v.palavrasProibidas, 'validadores.palavrasProibidas'),
  };

  if (raiz.agendamento !== undefined && raiz.agendamento !== null && !ehObj(raiz.agendamento)) {
    problemas.push('agendamento: deve ser um objeto');
  }
  const ag = ehObj(raiz.agendamento) ? raiz.agendamento : null;
  const agendamento: Agendamento | null = ag && {
    passagem: passagemDe(ag, 'passagem', 'agendamento.') ?? '',
    preferencia: textos(ag.preferencia, 'agendamento.preferencia').filter((chave, i) => {
      if (posicao.has(chave)) return true;
      problemas.push(`agendamento.preferencia[${i}]: ${aspas(chave)} não é objetivo da definição`);
      return false;
    }),
  };
  if (ag && ag.passagem === undefined) problemas.push('agendamento.passagem: obrigatório');

  if (raiz.formulario !== undefined && raiz.formulario !== null && !ehObj(raiz.formulario)) {
    problemas.push('formulario: deve ser um objeto');
  }
  const formulario = ehObj(raiz.formulario)
    ? { orientacao: texto(raiz.formulario, 'orientacao', 'formulario.', true) ?? '' }
    : null;

  const momentos = new Set<string>();
  const lembretes = lista(raiz.lembretes, 'lembretes').map((x, i): Lembrete => {
    const onde = `lembretes[${i}].`;
    const quando = texto(x, 'quando', onde, true) ?? '';
    if (quando && !(MOMENTOS_DE_LEMBRETE as readonly string[]).includes(quando)) {
      problemas.push(`${onde}quando: ${aspas(quando)} não é momento de lembrete (${MOMENTOS_DE_LEMBRETE.join(', ')})`);
    } else if (momentos.has(quando)) {
      problemas.push(`${onde}quando: ${aspas(quando)} aparece mais de uma vez`);
    }
    momentos.add(quando);
    return {
      quando: quando as MomentoDeLembrete,
      orientacao: texto(x, 'orientacao', onde, true) ?? '',
      falaExemplo: texto(x, 'falaExemplo', onde),
    };
  });

  if (raiz.resumoDaVisita !== undefined && raiz.resumoDaVisita !== null && !ehObj(raiz.resumoDaVisita)) {
    problemas.push('resumoDaVisita: deve ser um objeto');
  }
  const r = ehObj(raiz.resumoDaVisita) ? raiz.resumoDaVisita : null;
  const resumoDaVisita: ResumoDaVisitaDefinido | null = r && {
    campos: lista(r.campos, 'resumoDaVisita.campos').map((x, i) => {
      const onde = `resumoDaVisita.campos[${i}].`;
      const objetivo = texto(x, 'objetivo', onde);
      const anotacao = texto(x, 'anotacao', onde);
      if ((objetivo === null) === (anotacao === null)) {
        problemas.push(`resumoDaVisita.campos[${i}]: informe objetivo ou anotacao`);
      } else if (objetivo !== null && !posicao.has(objetivo)) {
        problemas.push(`${onde}objetivo: ${aspas(objetivo)} não é objetivo da definição`);
      }
      return { chave: objetivo ?? anotacao ?? '', rotulo: texto(x, 'rotulo', onde, true) ?? '' };
    }),
    objetivoDaVisita: texto(r, 'objetivoDaVisita', 'resumoDaVisita.', true) ?? '',
  };

  if (problemas.length) throw new ErroDefinicaoModelo(problemas);
  return {
    formulario,
    agendamento,
    lembretes,
    resumoDaVisita,
    codigo,
    nome,
    agente,
    objetivos,
    ferramentas,
    travas,
    passagens,
    aoConcluir,
    qualificacao,
    orientacoes,
    regrasDeConteudo,
    validadores,
  };
}

/** Versão do modelo: o código e os 7 primeiros caracteres do hash de blob do git, sobre os bytes do arquivo. */
export function versaoDoModelo(arquivo: URL): string {
  const bytes = readFileSync(arquivo);
  const hash = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  const codigo = decodeURIComponent(arquivo.pathname)
    .split('/')
    .pop()!
    .replace(/\.json$/, '');
  return `${codigo}@${hash.slice(0, 7)}`;
}

/**
 * A pasta dos modelos do repositório, packages/domain/modelos, para quem roda o código do pacote
 * direto no Node: o worker, as evals e os scripts. Montada em tempo de execução, e não com
 * `new URL(..., import.meta.url)`, que o empacotador do app web tentaria resolver na compilação.
 */
export function pastaDosModelos(): URL {
  const aqui = dirname(fileURLToPath(import.meta.url));
  return pathToFileURL(`${join(aqui, '..', '..', 'modelos')}/`);
}

/**
 * Lê todos os modelos da pasta, por código. Arquivo inválido lança: quem chama na subida não sobe
 * com uma definição quebrada. Pasta ausente ou vazia não tem modelos, e o produto sem modelo segue
 * no atendimento de hoje.
 * A pasta vem de quem chama, e não de um caminho fixo neste módulo: o DOMAIN também é empacotado
 * pelo app web, e o empacotador resolve na compilação todo `new URL(..., import.meta.url)`.
 */
export function lerModelosDeAtendimento(pasta: URL): Map<string, ModeloDeAtendimento> {
  const modelos = new Map<string, ModeloDeAtendimento>();
  if (!existsSync(pasta)) return modelos;
  const arquivos = readdirSync(pasta)
    .filter((a) => a.endsWith('.json'))
    .sort();
  for (const nomeArquivo of arquivos) {
    const arquivo = new URL(encodeURIComponent(nomeArquivo), pasta);
    let conteudo: unknown;
    try {
      conteudo = JSON.parse(readFileSync(arquivo, 'utf8'));
    } catch (erro) {
      throw new Error(`${nomeArquivo}: não é JSON válido`, { cause: erro });
    }
    let definicao: DefinicaoModelo;
    try {
      definicao = lerDefinicaoModelo(conteudo);
    } catch (erro) {
      if (erro instanceof ErroDefinicaoModelo) throw new ErroDefinicaoModelo(erro.problemas, nomeArquivo);
      throw erro;
    }
    if (`${definicao.codigo}.json` !== nomeArquivo) {
      throw new Error(`${nomeArquivo}: o código "${definicao.codigo}" deve ser o nome do arquivo`);
    }
    modelos.set(definicao.codigo, { definicao, versao: versaoDoModelo(arquivo) });
  }
  return modelos;
}

/**
 * A definição como vale para um produto: os objetivos que pedem as opções ao produto passam a tê-las.
 * É sobre ela que o motor trabalha. Produto sem o que a definição pede é erro de configuração.
 */
export interface ProdutoDaDefinicao {
  faixasRenda: FaixaRenda[];
  /** As dúvidas do produto marcadas para o convite, pelo tema e pelo rótulo do botão. */
  duvidasFrequentes?: { tema: string; rotulo: string }[];
}

export function resolverDefinicao(definicao: DefinicaoModelo, produto: ProdutoDaDefinicao): DefinicaoModelo {
  if (!definicao.objetivos.some((o) => o.opcoesDoProduto)) return definicao;
  return {
    ...definicao,
    objetivos: definicao.objetivos.map((o) => {
      if (!o.opcoesDoProduto) return o;
      const { fonte, passagem } = o.opcoesDoProduto;
      if (fonte === 'duvidasFrequentes') {
        // Produto sem dúvida marcada não é erro: o objetivo fica de resposta livre.
        const duvidas = produto.duvidasFrequentes ?? [];
        return { ...o, opcoes: duvidas.map((d) => ({ valor: d.tema, rotulo: d.rotulo, passagem: null })) };
      }
      if (!produto.faixasRenda.length) {
        throw new Error(`objetivo "${o.chave}": o produto não tem faixas de renda`);
      }
      return {
        ...o,
        opcoes: produto.faixasRenda.map((f) => ({
          valor: f.codigo,
          rotulo: f.rotuloCliente,
          passagem: f.levaAoEspecialista ? passagem : null,
        })),
      };
    }),
  };
}
