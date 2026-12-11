// Convenção de nomes do growth (A41): o produto está no nome da campanha, e a persona e o criativo,
// no nome do anúncio e do conjunto. O vínculo com o catálogo casa pelo código de anúncio do produto
// e da persona, e não pelo nome: "P1 Casal" serve a mais de uma persona.
//
//   Campanha: produto | persona | objetivo | mês
//   Conjunto: persona | criativo | idade | praça
//   Anúncio:  persona | criativo
//
// Nome fora do formato não é erro: o anúncio fica sem vínculo, para alguém corrigir.

export type NomesDoAnuncio = { campanha: string | null; conjunto: string | null; anuncio: string | null };

export type LeituraConvencao = {
  /** Código do produto, já normalizado. */
  produto: string | null;
  /** Código da persona, já normalizado: a primeira palavra do segmento ("P1" em "P1 Casal"). */
  persona: string | null;
  /** Rótulo do criativo, como o growth escreveu. Não diz ao agente o que o lead viu. */
  criativo: string | null;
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

function personaECriativo(nome: string | null): { persona: string; criativo: string } | null {
  const [persona, criativo] = segmentos(nome);
  const codigo = persona?.split(' ')[0];
  if (!codigo || !criativo) return null;
  return { persona: normalizarCodigoAnuncio(codigo), criativo };
}

export function lerConvencao(nomes: NomesDoAnuncio): LeituraConvencao {
  const daCampanha = segmentos(nomes.campanha);
  // Um nome sem separador não segue a convenção: não dá para tomar o nome inteiro como produto.
  const produto = daCampanha.length > 1 && daCampanha[0] ? normalizarCodigoAnuncio(daCampanha[0]) : null;
  const lido = personaECriativo(nomes.anuncio) ?? personaECriativo(nomes.conjunto);
  return { produto, persona: lido?.persona ?? null, criativo: lido?.criativo ?? null };
}

/**
 * Produto e persona do catálogo para o que foi lido dos nomes. Sem o produto, não há vínculo. A
 * persona é procurada só dentro do produto: a que não existe nele deixa o anúncio sem persona.
 */
export function resolverVinculo(
  leitura: LeituraConvencao,
  catalogo: CatalogoDeCodigos,
): { produtoId: string | null; perfilCompradorId: string | null } {
  const igual = (codigo: string | null, lido: string) => codigo !== null && normalizarCodigoAnuncio(codigo) === lido;
  const produto = leitura.produto ? catalogo.find((p) => igual(p.codigoAnuncio, leitura.produto!)) : undefined;
  if (!produto) return { produtoId: null, perfilCompradorId: null };
  const persona = leitura.persona ? produto.personas.find((p) => igual(p.codigoAnuncio, leitura.persona!)) : undefined;
  return { produtoId: produto.produtoId, perfilCompradorId: persona?.id ?? null };
}
