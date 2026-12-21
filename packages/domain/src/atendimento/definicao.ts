// Definição de um modelo de atendimento: um arquivo por público, numa pasta de modelos.
// Função pura na leitura do arquivo: confere tudo e recusa com todos os problemas, como o arquivo
// de produto. Esta versão lê só o que o motor usa: objetivos, ferramentas e travas. As outras
// seções do plano (docs/plan/modelos-de-atendimento.md) entram junto com quem as consome.
// A versão não é um nome manual: é o início do hash que o git dá ao arquivo (git hash-object),
// então muda sozinha com o texto.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { TOOLS_DO_AGENTE, type NomeTool } from '../visitas/index.ts';

export interface OpcaoObjetivo {
  /** O que fica gravado como resposta. */
  valor: string;
  /** O que o lead lê. */
  rotulo: string;
}

export interface Objetivo {
  /** Identifica a resposta na conversa. Não muda quando a ordem ou o texto mudam. */
  chave: string;
  /** O que o agente precisa saber do lead. */
  dado: string;
  /** Exemplo de tom, e não texto literal. */
  falaExemplo: string | null;
  /** Vazio = resposta livre. */
  opcoes: OpcaoObjetivo[];
}

/** O alvo não acontece antes de os objetivos de `depoisDe` estarem respondidos. */
export type Trava =
  | { alvo: 'objetivo'; objetivo: string; depoisDe: string[] }
  | { alvo: 'ferramenta'; ferramenta: NomeTool; depoisDe: string[] };

export interface DefinicaoModelo {
  codigo: string;
  nome: string;
  /** Na ordem em que o agente conduz. */
  objetivos: Objetivo[];
  /** As ferramentas que o agente usa neste modelo. */
  ferramentas: NomeTool[];
  travas: Trava[];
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

  const codigo = identificador(raiz, 'codigo', '');
  const nome = texto(raiz, 'nome', '', true) ?? '';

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
      return { valor, rotulo: texto(x, 'rotulo', ondeOpcao, true) ?? '' };
    });
    return { chave, dado: texto(o, 'dado', onde, true) ?? '', falaExemplo: texto(o, 'falaExemplo', onde), opcoes };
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

  if (problemas.length) throw new ErroDefinicaoModelo(problemas);
  return { codigo, nome, objetivos, ferramentas, travas };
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
