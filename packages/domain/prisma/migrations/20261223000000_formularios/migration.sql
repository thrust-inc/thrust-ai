-- Modelos de atendimento, etapa 5: o produto guarda os formulários cuja mensagem pronta o sistema
-- reconhece, e a mensagem do lead guarda o formulário e o resultado que foram lidos nela.
-- AlterTable
ALTER TABLE "Produtos" ADD COLUMN     "formularios" JSONB;

-- AlterTable
ALTER TABLE "Mensagens" ADD COLUMN     "formulario" TEXT;
