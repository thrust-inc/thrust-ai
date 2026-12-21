-- Modelos de atendimento, etapa 1: o produto aponta para a definição que conduz o atendimento dele.
-- Vazio em todos os produtos: o atendimento continua o de hoje até um produto receber um modelo.
-- AlterTable
ALTER TABLE "Produtos" ADD COLUMN     "modeloAtendimento" TEXT;
