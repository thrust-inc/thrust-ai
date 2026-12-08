-- Texto do template como está na Meta: a sincronização preenche, e o Agendador monta a mensagem
-- a partir dele. Linha sem corpo não é usada.
-- AlterTable
ALTER TABLE "Templates" ADD COLUMN     "corpo" TEXT;
