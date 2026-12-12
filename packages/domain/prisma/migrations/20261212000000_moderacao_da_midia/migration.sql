-- Moderation da imagem do lead: as categorias que o arquivo marcou e quando ele foi classificado.
-- Sem a data, a mídia não passou pela Moderation, e o CHAT avisa antes de a equipe abrir.
-- AlterTable
ALTER TABLE "Midias" ADD COLUMN     "moderacao" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "moderadaEm" TIMESTAMPTZ(3);
