-- Tabela de preços do produto (A29): uma linha por combinação à venda de planta e categoria, com a
-- área e o preço "a partir de" dela. A planta e a categoria são sempre do mesmo produto da linha.
-- CreateIndex
CREATE UNIQUE INDEX "CategoriasUnidade_produtoId_id_key" ON "CategoriasUnidade"("produtoId", "id");

-- CreateTable
CREATE TABLE "PrecosUnidade" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "tipologiaId" UUID NOT NULL,
    "categoriaId" UUID NOT NULL,
    "areaM2" DECIMAL(8,2) NOT NULL,
    "precoMin" DECIMAL(12,2) NOT NULL,
    "vagas" INTEGER,
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PrecosUnidade_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrecosUnidade_produtoId_tipologiaId_categoriaId_areaM2_key" ON "PrecosUnidade"("produtoId", "tipologiaId", "categoriaId", "areaM2");

-- AddForeignKey
ALTER TABLE "PrecosUnidade" ADD CONSTRAINT "PrecosUnidade_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrecosUnidade" ADD CONSTRAINT "PrecosUnidade_produtoId_tipologiaId_fkey" FOREIGN KEY ("produtoId", "tipologiaId") REFERENCES "Tipologias"("produtoId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PrecosUnidade" ADD CONSTRAINT "PrecosUnidade_produtoId_categoriaId_fkey" FOREIGN KEY ("produtoId", "categoriaId") REFERENCES "CategoriasUnidade"("produtoId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
