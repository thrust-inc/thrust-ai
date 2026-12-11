-- Código de anúncio do produto e da persona (A41): é por ele que o nome da campanha e do anúncio,
-- escritos pelo growth, levam ao produto e à persona do catálogo.
-- AlterTable
ALTER TABLE "Produtos" ADD COLUMN     "codigoAnuncio" TEXT;

-- AlterTable
ALTER TABLE "PerfisComprador" ADD COLUMN     "codigoAnuncio" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Produtos_codigoAnuncio_key" ON "Produtos"("codigoAnuncio");

-- CreateIndex
CREATE UNIQUE INDEX "PerfisComprador_produtoId_codigoAnuncio_key" ON "PerfisComprador"("produtoId", "codigoAnuncio");
