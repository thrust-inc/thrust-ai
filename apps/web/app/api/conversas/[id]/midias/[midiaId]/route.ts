// O arquivo de uma mídia da conversa, para a tela do CHAT. O bucket é privado: a rota confere a
// sessão e o acesso à conversa e redireciona para um endereço assinado do Spaces, de vida curta.
// O endereço da rota é estável, então a tela não recarrega a imagem nem o áudio a cada leitura.
import { arquivoDaMidia } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA } from '../../../../../../lib/api.ts';
import { db } from '../../../../../../lib/db.ts';
import { armazenamentoDeMidia, VALIDADE_URL_MIDIA_S } from '../../../../../../lib/midia.ts';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; midiaId: string }> }) {
  const { id, midiaId } = await params;
  if (!ehUuid(id) || !ehUuid(midiaId)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) => {
    const armazenamento = armazenamentoDeMidia();
    const arquivo = armazenamento && (await arquivoDaMidia(db(), sessao.ctx, { conversaId: id, midiaId }));
    if (!armazenamento || !arquivo) return NAO_ENCONTRADA();
    const destino = await armazenamento.urlAssinada(arquivo.storageKey, VALIDADE_URL_MIDIA_S);
    return new Response(null, {
      status: 302,
      // O navegador guarda o redirecionamento por menos tempo do que o endereço assinado vale.
      headers: { location: destino, 'cache-control': `private, max-age=${VALIDADE_URL_MIDIA_S - 60}` },
    });
  });
}
