import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';

/**
 * Cadastra o número do agente em WaAccounts, se ainda não existe. O worker chama na subida, com
 * os ids que vêm da configuração: a ENTRADA recusa mensagem de número que não está cadastrado.
 */
export async function garantirNumero(
  db: Db,
  numero: { wabaId: string; phoneNumberId: string; datasetId?: string | null },
  relogio: Relogio,
): Promise<void> {
  const agora = relogio.agora();
  // Só os dois ids, campo a campo: quem chama pode passar um objeto maior (a configuração da Meta
  // traz o token), e o erro de validação do Prisma imprime os argumentos no log.
  const { wabaId, phoneNumberId } = numero;
  // O conjunto de dados dos eventos da conta (A42) segue a configuração: sem ele, nada é enviado.
  const datasetId = numero.datasetId ?? null;
  await db.cliente(CTX_SISTEMA).waAccounts.upsert({
    where: { phoneNumberId },
    create: { wabaId, phoneNumberId, datasetId, createdAt: agora, updatedAt: agora },
    update: { wabaId, datasetId, updatedAt: agora },
  });
}
