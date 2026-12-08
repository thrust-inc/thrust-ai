-- Reconciliação: desde quando a mensagem está incerta. O prazo de 5 minutos conta daqui.
-- AlterTable
ALTER TABLE "Mensagens" ADD COLUMN     "dataIncerta" TIMESTAMPTZ(3);
