-- Variáveis do template enviado: a SAÍDA manda o nome do template e estes parâmetros à Meta.
-- AlterTable
ALTER TABLE "Mensagens" ADD COLUMN     "templateParametros" JSONB;
