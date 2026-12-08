-- Repetição do envio com erro passageiro: quantas vezes já repetiu e a partir de quando pode sair de novo.
-- AlterTable
ALTER TABLE "Mensagens" ADD COLUMN     "tentativas" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "proximaTentativaEm" TIMESTAMPTZ(3);
