// Sincronização de AnunciosMeta com a conta de anúncios (A41). O adaptador lê a Marketing API, e
// aqui só se grava. O que a Meta diz do anúncio entra onde a linha está em branco, e o vínculo com
// o produto e a persona só é dado ao anúncio que ainda não tem produto: o que foi ligado à mão, pelo
// arquivo do catálogo ou pelo painel, não é desfeito. Por isso uma segunda rodada não muda nada.
import { CTX_SISTEMA, type Db, type Relogio, type Transacao } from '../base/index.ts';
import type { AnuncioDaMeta } from '../canal/index.ts';
import { enfileirar, PRIORIDADE } from '../fila/index.ts';
import { lerConvencao, resolverVinculo, type CatalogoDeCodigos } from './convencao.ts';

/** Anúncio lido na Meta que ficou sem produto: nome fora da convenção ou código fora do catálogo. */
export type AnuncioSemVinculo = { sourceId: string; campanha: string | null; nome: string | null };

async function catalogoDeCodigos(tx: Transacao): Promise<CatalogoDeCodigos> {
  const produtos = await tx.produtos.findMany({
    where: { codigoAnuncio: { not: null } },
    select: {
      id: true,
      codigoAnuncio: true,
      perfisComprador: { where: { codigoAnuncio: { not: null } }, select: { id: true, codigoAnuncio: true } },
    },
  });
  return produtos.map((p) => ({ produtoId: p.id, codigoAnuncio: p.codigoAnuncio, personas: p.perfisComprador }));
}

/** Grava um anúncio da Meta. Devolve o que ficou sem produto, ou nulo. */
async function gravar(
  tx: Transacao,
  anuncio: AnuncioDaMeta,
  catalogo: CatalogoDeCodigos,
  agora: Date,
): Promise<AnuncioSemVinculo | null> {
  const leitura = lerConvencao({ campanha: anuncio.campanha, conjunto: anuncio.conjunto, anuncio: anuncio.nome });
  const { criativo, ...vinculo } = resolverVinculo(leitura, catalogo);
  const daMeta = {
    nome: criativo ?? anuncio.nome,
    campanha: anuncio.campanha,
    conjunto: anuncio.conjunto,
    textoAnuncio: anuncio.texto,
    cta: anuncio.cta,
  };
  const atual = await tx.anunciosMeta.findUnique({ where: { sourceId: anuncio.id } });
  if (!atual) {
    await tx.anunciosMeta.create({
      data: {
        sourceId: anuncio.id,
        ...daMeta,
        ...vinculo,
        mensagemPronta: anuncio.mensagemPronta,
        sincronizadoEm: agora,
        createdAt: agora,
        updatedAt: agora,
      },
    });
  } else {
    const emBranco = Object.fromEntries(
      Object.entries(daMeta).filter(([campo, valor]) => valor !== null && atual[campo as keyof typeof daMeta] === null),
    );
    const ganhaVinculo = atual.produtoId === null && vinculo.produtoId !== null;
    // O growth pode trocar o modelo da conversa: este campo acompanha a Meta, e não só quando está vazio (A46).
    const pronta = anuncio.mensagemPronta;
    const trocaPronta = pronta !== null && pronta !== atual.mensagemPronta;
    const mudou = ganhaVinculo || trocaPronta || Object.keys(emBranco).length > 0 || atual.sincronizadoEm === null;
    if (mudou) {
      await tx.anunciosMeta.update({
        where: { id: atual.id },
        data: {
          ...emBranco,
          ...(trocaPronta ? { mensagemPronta: pronta } : {}),
          ...(ganhaVinculo ? vinculo : {}),
          sincronizadoEm: atual.sincronizadoEm ?? agora,
          updatedAt: agora,
        },
      });
    }
    if (ganhaVinculo) await darProdutoAsConversas(tx, atual.id, vinculo.produtoId!, agora);
  }
  const produtoId = atual?.produtoId ?? vinculo.produtoId;
  return produtoId ? null : { sourceId: anuncio.id, campanha: anuncio.campanha, nome: anuncio.nome };
}

/**
 * O lead que chegou antes de o anúncio ter produto ficou sem produto ativo e sem origem. Quando o
 * vínculo chega, a conversa que ainda aponta para o anúncio e segue sem os dois ganha o produto,
 * como teria ganhado na entrada. Produto que não está ativo não recebe lead (A24).
 */
async function darProdutoAsConversas(tx: Transacao, anuncioId: string, produtoId: string, agora: Date): Promise<void> {
  const produto = await tx.produtos.findUnique({ where: { id: produtoId }, select: { status: true } });
  if (produto?.status !== 'ativo') return;
  await tx.conversas.updateMany({
    where: { atribuicaoAtiva: { anuncioId }, produtoAtivoId: null, produtoOrigemId: null },
    data: { produtoAtivoId: produtoId, produtoOrigemId: produtoId, updatedAt: agora },
  });
}

/** Grava a lista de anúncios da conta. Anúncio que saiu da lista fica como está: o lead dele existe. */
export async function sincronizarAnuncios(
  db: Db,
  lista: readonly AnuncioDaMeta[],
  relogio: Relogio,
): Promise<{ semVinculo: AnuncioSemVinculo[] }> {
  const agora = relogio.agora();
  return db.cliente(CTX_SISTEMA).$transaction(
    async (tx) => {
      const catalogo = await catalogoDeCodigos(tx);
      const semVinculo: AnuncioSemVinculo[] = [];
      for (const anuncio of lista) {
        const sem = await gravar(tx, anuncio, catalogo, agora);
        if (sem) semVinculo.push(sem);
      }
      return { semVinculo };
    },
    { timeout: 30_000 },
  );
}

/** O source_id de uma linha de AnunciosMeta, para a task que busca o anúncio na Meta. */
export async function sourceIdDoAnuncio(db: Db, anuncioId: string): Promise<string | null> {
  const a = await db
    .cliente(CTX_SISTEMA)
    .anunciosMeta.findUnique({ where: { id: anuncioId }, select: { sourceId: true } });
  return a?.sourceId ?? null;
}

/**
 * Resultado da busca de um anúncio pelo source_id. Nulo é o id que a Meta não devolveu como
 * anúncio. A linha fica como está, e o próximo referral busca de novo: a Meta responde do mesmo
 * jeito para uma publicação e para o token sem permissão de leitura, e fechar a linha aqui
 * deixaria o anúncio sem vínculo para sempre.
 */
export async function gravarAnuncioBuscado(
  db: Db,
  anuncioId: string,
  anuncio: AnuncioDaMeta | null,
  relogio: Relogio,
): Promise<{ semVinculo: AnuncioSemVinculo | null }> {
  const agora = relogio.agora();
  return db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    const linha = await tx.anunciosMeta.findUnique({ where: { id: anuncioId }, select: { sourceId: true } });
    if (!linha) return { semVinculo: null };
    if (!anuncio || anuncio.id !== linha.sourceId) {
      return { semVinculo: { sourceId: linha.sourceId, campanha: null, nome: null } };
    }
    return { semVinculo: await gravar(tx, anuncio, await catalogoDeCodigos(tx), agora) };
  });
}

/**
 * A entrada pede a busca do anúncio que chegou no referral e nunca foi lido na Meta. Um job por
 * anúncio: a falha da Meta fica no job, e o turno do lead não espera por ele. A prioridade é a do
 * lead, para a busca rodar durante o debounce: com o produto do anúncio, o turno já começa com a
 * origem da conversa e a trava da indicação (A37).
 */
export async function enfileirarBuscaDoAnuncio(
  tx: Transacao,
  anuncio: { id: string; sourceId: string },
): Promise<void> {
  await enfileirar(
    tx,
    'buscarAnuncio',
    { anuncioId: anuncio.id },
    { prioridade: PRIORIDADE.lead, jobKey: `buscarAnuncio:${anuncio.sourceId}`, maxAttempts: 5 },
  );
}
