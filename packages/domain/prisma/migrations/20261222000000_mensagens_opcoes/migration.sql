-- Modelos de atendimento, etapa 3: a mensagem do agente pode levar opções (botões ou lista), e a
-- mensagem do lead guarda o id da opção em que ele tocou.
-- AlterTable
ALTER TABLE "Mensagens" ADD COLUMN     "opcaoId" TEXT,
ADD COLUMN     "opcoes" JSONB;
