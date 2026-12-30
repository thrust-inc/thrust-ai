// O lead sem produto que cita um pelo nome. O sistema não deduz o produto: só vale o nome que o
// catálogo aceita, e só quando o turno cita um único produto ativo.
import type { Relogio, Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { produtosCitados } from '../catalogo/index.ts';
import { citaFormulario } from './formulario.ts';

/**
 * Procura, nas mensagens que o lead mandou neste turno, o nome de um produto. Achando um só, a
 * conversa passa a ser dele. Vale em qualquer turno, enquanto a conversa não tem produto, nem pelo
 * anúncio. A origem da conversa fica como está: ela é a do anúncio.
 * O turno que fala de formulário fica de fora: o reconhecido já deu o produto, e o que o lead editou
 * é da equipe, que lê as respostas na mensagem.
 */
export async function vincularProdutoCitado(
  tx: Transacao,
  turn: { id: string; conversaId: string },
  relogio: Relogio,
): Promise<boolean> {
  const conversa = await tx.conversas.findUniqueOrThrow({
    where: { id: turn.conversaId },
    select: { produtoAtivoId: true, atribuicaoAtiva: { select: { anuncio: { select: { produtoId: true } } } } },
  });
  if (conversa.produtoAtivoId || conversa.atribuicaoAtiva?.anuncio.produtoId) return false;

  const mensagens = await tx.mensagens.findMany({
    where: { turnId: turn.id, direcao: 'entrada', texto: { not: null } },
    select: { texto: true },
  });
  const textos = mensagens.map((m) => m.texto!);
  if (!textos.length || textos.some(citaFormulario)) return false;

  const produtos = await tx.produtos.findMany({
    where: { status: 'ativo' },
    select: { id: true, nomesAceitos: true },
  });
  // Cada mensagem é lida por si: o nome não se forma do fim de uma com o começo da outra.
  const citados = new Map(textos.flatMap((t) => produtosCitados(t, produtos)).map((c) => [c.produtoId, c]));
  if (citados.size !== 1) return false;
  const [citado] = citados.values();

  await tx.conversas.update({
    where: { id: turn.conversaId },
    data: { produtoAtivoId: citado!.produtoId, updatedAt: relogio.agora() },
  });
  await registrarEvento(
    tx,
    {
      tipo: 'produto_citado',
      entidade: 'Conversas',
      entidadeId: turn.conversaId,
      ator: 'sistema',
      dados: { produtoId: citado!.produtoId, nome: citado!.nome },
    },
    relogio,
  );
  return true;
}
