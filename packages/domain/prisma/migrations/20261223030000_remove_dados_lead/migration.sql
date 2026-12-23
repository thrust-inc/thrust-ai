-- DadosLead era preenchida pela agente de antes dos modelos de atendimento. Desde a reforma, o que o
-- lead conta fica em RespostasObjetivo, por conversa, e nada mais grava nem lê esta tabela. Os dois
-- enums eram só dela.
-- DropForeignKey
ALTER TABLE "DadosLead" DROP CONSTRAINT "DadosLead_leadId_fkey";

-- DropTable
DROP TABLE "DadosLead";

-- DropEnum
DROP TYPE "Finalidade";

-- DropEnum
DROP TYPE "FormaPagamento";
