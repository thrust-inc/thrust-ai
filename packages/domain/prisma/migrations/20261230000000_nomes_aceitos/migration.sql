-- O produto guarda os nomes pelos quais o lead sem produto pode citá-lo numa mensagem.
-- AlterTable
ALTER TABLE "Produtos" ADD COLUMN     "nomesAceitos" TEXT[];
