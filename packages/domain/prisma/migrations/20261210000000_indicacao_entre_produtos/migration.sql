-- Indicação entre produtos (A37). Cada produto declara se indica e se pode ser indicado; o padrão,
-- nenhum, não indica nem é indicado. A regra que vale na conversa é a do produto de origem, o do
-- anúncio pelo qual o lead chegou. Sem produto a indicar, a equipe recebe um aviso no painel.
-- CreateEnum
CREATE TYPE "Indicacao" AS ENUM ('nenhum', 'mesma_incorporadora', 'todos');

-- AlterEnum
ALTER TYPE "TipoNotificacao" ADD VALUE 'indicacao_pendente';

-- AlterTable
ALTER TABLE "Produtos" ADD COLUMN     "indicacao" "Indicacao" NOT NULL DEFAULT 'nenhum';

-- AlterTable
ALTER TABLE "Conversas" ADD COLUMN     "produtoOrigemId" UUID;

-- AddForeignKey
ALTER TABLE "Conversas" ADD CONSTRAINT "Conversas_produtoOrigemId_fkey" FOREIGN KEY ("produtoOrigemId") REFERENCES "Produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Conversas que já existem: a origem é o produto do anúncio em vigor e, sem ele, o produto ativo.
UPDATE "Conversas" c
   SET "produtoOrigemId" = COALESCE(
         (SELECT a."produtoId"
            FROM "AtribuicoesAnuncio" t
            JOIN "AnunciosMeta" a ON a.id = t."anuncioId"
           WHERE t.id = c."atribuicaoAtivaId"),
         c."produtoAtivoId")
 WHERE c."produtoAtivoId" IS NOT NULL OR c."atribuicaoAtivaId" IS NOT NULL;
