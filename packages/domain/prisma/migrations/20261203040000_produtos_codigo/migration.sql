-- C7: o script de import encontra o produto pelo código do arquivo, para rodar de novo sem duplicar.
ALTER TABLE "Produtos" ADD COLUMN "codigo" TEXT;
CREATE UNIQUE INDEX "Produtos_codigo_key" ON "Produtos"("codigo");
