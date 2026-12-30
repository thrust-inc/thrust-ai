// Arquivos de produto dos testes. O Torre Bela Vista vem do catálogo real, em packages/domain/catalogo.
// O Jardim Aurora e o Mirante do Rio são fictícios e só existem aqui, como massa de teste: ficam em
// test/catalogo e não entram no import do catálogo.
export const urlDoProduto = (nome: string) =>
  new URL(nome.startsWith('ficticio-') ? `./catalogo/${nome}` : `../catalogo/${nome}`, import.meta.url);

/**
 * Anúncios de teste do produto, como a sincronização com a Meta os deixa: ligados ao produto e,
 * quando há, à persona pelo código dela. O arquivo do catálogo não cadastra anúncios.
 */
export async function inserirAnuncios(
  pool: { query(sql: string, p?: unknown[]): Promise<unknown> },
  produtoId: string,
  anuncios: { sourceId: string; nome: string; persona?: string }[],
): Promise<void> {
  for (const a of anuncios) {
    await pool.query(
      `INSERT INTO "AnunciosMeta" (id, "sourceId", nome, "produtoId", "perfilCompradorId", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3,
               (SELECT id FROM "PerfisComprador" WHERE "produtoId" = $3 AND codigo = $4), now())`,
      [a.sourceId, a.nome, produtoId, a.persona ?? null],
    );
  }
}

/** Os anúncios do Jardim Aurora e do Mirante do Rio que os testes usam. */
export const ANUNCIOS_AURORA = [
  { sourceId: 'ficticio-aurora-01', nome: 'primeiro_imovel_c01', persona: 'primeiro_imovel' },
  { sourceId: 'ficticio-aurora-02', nome: 'familia_c01', persona: 'familia_crescendo' },
  { sourceId: 'ficticio-aurora-03', nome: 'institucional' },
];
export const ANUNCIOS_MIRANTE = [
  { sourceId: 'ficticio-mirante-01', nome: 'investidor_c01', persona: 'investidor_temporada' },
  { sourceId: 'ficticio-mirante-02', nome: 'executivo_c01', persona: 'executivo_transferido' },
];
