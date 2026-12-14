// Convenção de nomes do growth (A41): o produto está no nome da campanha, e a persona e o criativo,
// no nome do anúncio e do conjunto. O vínculo com o catálogo casa pelo código de anúncio do produto
// e da persona, e não pelo nome: "P1 Casal" serve a mais de uma persona.
//
//   Campanha: produto | persona | objetivo | mês
//   Conjunto: persona | criativo | idade | praça
//   Anúncio:  persona | criativo
//
// O formato varia de campanha para campanha (prefixo de data, ordem dos segmentos). Por isso o
// produto é procurado como palavra inteira em qualquer ponto do nome da campanha, e a persona é a
// primeira palavra de qualquer segmento ("P1" em "P1 Casal"), com o criativo no segmento seguinte.
// Nome fora do formato não é erro: o anúncio fica sem vínculo, para alguém corrigir.

export type NomesDoAnuncio = { campanha: string | null; conjunto: string | null; anuncio: string | null };

export type LeituraConvencao = {
  /** Nome da campanha, normalizado: é nele que se procura o código do produto. */
  campanha: string | null;
  /**
   * Segmentos do nome do anúncio e, depois, do conjunto que podem ser uma persona: a primeira
   * palavra, normalizada, e o segmento seguinte, que é o rótulo do criativo como o growth o escreveu
   * (ele não diz ao agente o que o lead viu).
   */
  candidatas: { codigo: string; criativo: string }[];
};

export type CatalogoDeCodigos = {
  produtoId: string;
  codigoAnuncio: string | null;
  personas: { id: string; codigoAnuncio: string | null }[];
}[];

/** Caixa, acento e espaços a mais não distinguem um código do outro. */
export function normalizarCodigoAnuncio(codigo: string): string {
  return codigo
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** O Gerenciador de Anúncios põe "— Cópia" (ou "- Copy 2") no nome do que é duplicado. */
const SUFIXO_DE_COPIA = /\s*[-–—]\s*(c[óo]pia|copy)(\s*\d+)?\s*$/i;

function segmentos(nome: string | null): string[] {
  if (!nome) return [];
  return nome.split('|').map((s) => s.replace(SUFIXO_DE_COPIA, '').replace(/\s+/g, ' ').trim());
}

function candidatasDe(nome: string | null): LeituraConvencao['candidatas'] {
  const partes = segmentos(nome);
  return partes.flatMap((parte, i) => {
    const codigo = parte.split(' ')[0];
    const criativo = partes[i + 1];
    return codigo && criativo ? [{ codigo: normalizarCodigoAnuncio(codigo), criativo }] : [];
  });
}

export function lerConvencao(nomes: NomesDoAnuncio): LeituraConvencao {
  const campanha = nomes.campanha?.trim() ? normalizarCodigoAnuncio(nomes.campanha) : null;
  return { campanha, candidatas: [...candidatasDe(nomes.anuncio), ...candidatasDe(nomes.conjunto)] };
}

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O código como palavra inteira: "JOY" não casa dentro de "ENJOY", e "[11/12] JOY LAPA" casa "JOY LAPA". */
function contem(nome: string, codigo: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapar(codigo)}(?![\\p{L}\\p{N}])`, 'u').test(nome);
}

/**
 * Produto, persona e criativo do catálogo para o que foi lido dos nomes. Sem o produto, não há
 * vínculo. Com mais de um produto no nome vale o de código mais longo ("JOY LAPA" sobre "JOY"), e o
 * empate deixa o anúncio sem vínculo em vez de ligá-lo ao produto errado. A persona é procurada só
 * dentro do produto: a que não existe nele deixa o anúncio sem persona.
 */
export function resolverVinculo(
  leitura: LeituraConvencao,
  catalogo: CatalogoDeCodigos,
): { produtoId: string | null; perfilCompradorId: string | null; criativo: string | null } {
  const criativoPadrao = leitura.candidatas[0]?.criativo ?? null;
  const semVinculo = { produtoId: null, perfilCompradorId: null, criativo: criativoPadrao };
  if (!leitura.campanha) return semVinculo;
  const nome = leitura.campanha;
  const achados = catalogo.flatMap((p) => {
    const codigo = p.codigoAnuncio ? normalizarCodigoAnuncio(p.codigoAnuncio) : '';
    return codigo && contem(nome, codigo) ? [{ produto: p, tamanho: codigo.length }] : [];
  });
  const maior = Math.max(0, ...achados.map((a) => a.tamanho));
  const vencedores = achados.filter((a) => a.tamanho === maior);
  if (vencedores.length !== 1) return semVinculo;

  const produto = vencedores[0]!.produto;
  for (const candidata of leitura.candidatas) {
    const persona = produto.personas.find(
      (p) => p.codigoAnuncio !== null && normalizarCodigoAnuncio(p.codigoAnuncio) === candidata.codigo,
    );
    if (persona) return { produtoId: produto.produtoId, perfilCompradorId: persona.id, criativo: candidata.criativo };
  }
  return { produtoId: produto.produtoId, perfilCompradorId: null, criativo: criativoPadrao };
}
