-- A tipologia passa a ser uma combinação de planta, área e categoria (A29, A30): uma área só, a
-- categoria da unidade e a vaga ficam nela, e o preço sai da categoria. A área antiga, que era uma
-- faixa por planta, não é convertida: o import recria as tipologias a partir do arquivo do produto.
-- AlterTable
ALTER TABLE "CategoriasUnidade" DROP COLUMN "precoMin";

-- AlterTable
ALTER TABLE "Tipologias" DROP COLUMN "areaMinM2",
DROP COLUMN "areaMaxM2",
ADD COLUMN     "areaM2" DECIMAL(8,2),
ADD COLUMN     "categoriaId" UUID,
ADD COLUMN     "vagas" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "CategoriasUnidade_produtoId_id_key" ON "CategoriasUnidade"("produtoId", "id");

-- AddForeignKey
ALTER TABLE "Tipologias" ADD CONSTRAINT "Tipologias_produtoId_categoriaId_fkey" FOREIGN KEY ("produtoId", "categoriaId") REFERENCES "CategoriasUnidade"("produtoId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
