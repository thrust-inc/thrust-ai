-- Modelos de atendimento, etapa 2: a dúvida frequente é uma objeção do produto com campos a mais.
-- O agente oferece no convite as marcadas, pelo rótulo do botão, e a resposta tem um limite escrito.
-- AlterTable
ALTER TABLE "NotasProduto" ADD COLUMN     "naoDizer" TEXT,
ADD COLUMN     "oferecerNoConvite" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "quandoOferecer" TEXT,
ADD COLUMN     "rotuloBotao" TEXT;
