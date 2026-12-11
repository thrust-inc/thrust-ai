-- Título e corpo do referral do click-to-WhatsApp (A41). O webhook já os trazia, e eram descartados.
-- AlterTable
ALTER TABLE "AtribuicoesAnuncio" ADD COLUMN     "titulo" TEXT,
ADD COLUMN     "corpo" TEXT;
