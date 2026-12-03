// Tool enviarMidia: a mídia precisa ser do produto ativo da conversa e passar pela mesma regra de
// envio de responder. Grava a mensagem pendente com a mídia ligada; a SAÍDA do WhatsApp envia o
// arquivo na etapa 4 (o simulador mostra a descrição).
import type { Db, Relogio } from '../base/index.ts';
import { enfileirarEnvio, iniciativaDoTrigger, validarEnvio } from '../saida/index.ts';
import { comoDono, type TurnoEmCurso } from '../turnos/index.ts';
import type { ErroTool } from './responder.ts';

export async function enviarMidia(
  db: Db,
  turno: TurnoEmCurso,
  args: { midiaId: string },
  relogio: Relogio,
): Promise<{ ok: true; mensagemId: string } | ErroTool> {
  return comoDono(db, turno, relogio, async (tx, turn, agora) => {
    const conversa = await tx.conversas.findUniqueOrThrow({ where: { id: turn.conversaId } });
    // Mídia da biblioteca do produto: do produto ativo e ainda sem mensagem.
    const midia = conversa.produtoAtivoId
      ? await tx.midias.findFirst({ where: { id: args.midiaId, produtoId: conversa.produtoAtivoId, mensagemId: null } })
      : null;
    if (!midia) {
      return {
        ok: false,
        codigo: 'parametro_invalido',
        orientacao: 'Essa mídia não é do produto ativo.',
      } satisfies ErroTool;
    }
    const validacao = validarEnvio(conversa, iniciativaDoTrigger(turn.trigger), agora);
    if (!validacao.ok) {
      return {
        ok: false,
        codigo: validacao.codigo,
        orientacao: 'A mensagem não pode ser enviada agora.',
      } satisfies ErroTool;
    }
    const mensagem = await tx.mensagens.create({
      data: {
        conversaId: turn.conversaId,
        turnId: turn.id,
        direcao: 'saida',
        origem: 'agente',
        texto: midia.descricao,
        status: 'pendente',
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true },
    });
    await tx.midias.create({
      data: {
        direcao: 'enviada',
        produtoId: midia.produtoId,
        tipologiaId: midia.tipologiaId,
        mensagemId: mensagem.id,
        tipo: midia.tipo,
        mime: midia.mime,
        tamanho: midia.tamanho,
        storageKey: midia.storageKey,
        descricao: midia.descricao,
        createdAt: agora,
        updatedAt: agora,
      },
    });
    await enfileirarEnvio(tx, mensagem.id);
    return { ok: true as const, mensagemId: mensagem.id };
  });
}
