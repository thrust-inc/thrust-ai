// atribuirAnuncio: cada referral vira uma linha em AtribuicoesAnuncio, e a conversa passa a
// apontar para a mais recente. Roda na ENTRADA, porque o referral só existe no payload do evento.
// Anúncio desconhecido nasce sem produto (A20); com produto ativo, ele vira o produto ativo da
// conversa. Produto que não está ativo não recebe lead (A24): a atribuição fica, sem produto.
// O produto do anúncio é também a origem da conversa (A37), e é a regra dele que vale na
// indicação. Anúncio sem produto, ou de produto que não está ativo, não mexe na origem.
// O LeadSubmitted sai quando a conversa vira real (A47). Se ela já virou antes, a atribuição nova
// grava o dela aqui.
// O anúncio que nunca foi lido na Meta e não tem produto entra na fila da busca (A41).
import { enfileirarBuscaDoAnuncio } from '../anuncios/index.ts';
import type { Transacao } from '../base/index.ts';
import type { Referral } from '../canal/index.ts';
import { registrarEventoMeta } from '../efeitos/index.ts';

export async function atribuirAnuncio(
  tx: Transacao,
  p: { conversaId: string; referral: Referral; dataReferral: Date; agora: Date },
): Promise<void> {
  const { conversaId, referral, dataReferral, agora } = p;
  const anuncio =
    (await tx.anunciosMeta.findUnique({ where: { sourceId: referral.sourceId }, include: { produto: true } })) ??
    (await tx.anunciosMeta.create({
      data: { sourceId: referral.sourceId, createdAt: agora, updatedAt: agora },
      include: { produto: true },
    }));
  const atribuicao = await tx.atribuicoesAnuncio.create({
    data: {
      conversaId,
      anuncioId: anuncio.id,
      sourceId: referral.sourceId,
      ctwaClid: referral.ctwaClid ?? null,
      titulo: referral.titulo ?? null,
      corpo: referral.corpo ?? null,
      dataReferral,
      createdAt: agora,
      updatedAt: agora,
    },
  });
  const antes = await tx.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    select: { produtoAtivoId: true, etapaPortao: true },
  });
  const conversa = await tx.conversas.update({
    where: { id: conversaId },
    data: {
      atribuicaoAtivaId: atribuicao.id,
      ...(anuncio.produto?.status === 'ativo'
        ? { produtoAtivoId: anuncio.produto.id, produtoOrigemId: anuncio.produto.id }
        : {}),
      updatedAt: agora,
    },
    select: { dataConversaReal: true, dataEnvioTriagem: true, produtoAtivoId: true },
  });
  // No meio do portão (A46), ele decide de novo com o produto atual. A resposta dada só vale para o
  // mesmo produto; o nome, que é do lead, continua valendo.
  if (antes.etapaPortao === 'pergunta' || antes.etapaPortao === 'nome') {
    await tx.conversas.update({
      where: { id: conversaId },
      data: {
        etapaPortao: 'pendente',
        tentativasPortao: 0,
        nomeOferecidoPortao: null,
        ...(conversa.produtoAtivoId === antes.produtoAtivoId ? {} : { perguntaPortao: null, respostaPortao: null }),
        updatedAt: agora,
      },
    });
  }
  // A conversa que a equipe mandou de volta para a Triagem não conta como real para o anúncio novo (A49).
  if (conversa.dataConversaReal && !conversa.dataEnvioTriagem) {
    await registrarEventoMeta(tx, conversaId, 'conversa_real', { agora: () => agora });
  }
  if (!anuncio.produtoId && !anuncio.sincronizadoEm) await enfileirarBuscaDoAnuncio(tx, anuncio);
}
