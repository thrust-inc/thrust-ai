import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';

/**
 * Cadastra o número do agente em WaAccounts, se ainda não existe. O worker chama na subida, com
 * os ids que vêm da configuração: a ENTRADA recusa mensagem de número que não está cadastrado.
 */
export async function garantirNumero(
  db: Db,
  numero: { wabaId: string; phoneNumberId: string },
  relogio: Relogio,
): Promise<void> {
  const agora = relogio.agora();
  await db.cliente(CTX_SISTEMA).waAccounts.upsert({
    where: { phoneNumberId: numero.phoneNumberId },
    create: { ...numero, createdAt: agora, updatedAt: agora },
    update: { wabaId: numero.wabaId, updatedAt: agora },
  });
}
