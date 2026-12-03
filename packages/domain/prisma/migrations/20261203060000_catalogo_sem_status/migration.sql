-- O catálogo não tem status de validação: item preenchido vale, item em branco não tem resposta.
ALTER TABLE "NotasProduto" DROP COLUMN "status";
ALTER TABLE "PoliticasProduto" DROP COLUMN "status";
ALTER TABLE "CategoriasUnidade" DROP COLUMN "statusUsos";
DROP TYPE "StatusValidacao";
