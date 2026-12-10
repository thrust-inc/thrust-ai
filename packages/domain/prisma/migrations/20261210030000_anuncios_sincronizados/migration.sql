-- Sincronização dos anúncios com a conta na Meta (A41): os nomes da campanha e do conjunto, de onde
-- saem o produto e a persona, e a data da última leitura.
-- AlterTable
ALTER TABLE "AnunciosMeta" ADD COLUMN     "campanha" TEXT,
ADD COLUMN     "conjunto" TEXT,
ADD COLUMN     "sincronizadoEm" TIMESTAMPTZ(3);
