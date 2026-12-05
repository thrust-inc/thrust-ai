-- O que o lead precisa informar antes do preço de uma planta (A29). Vazio = regra geral.
-- AlterTable
ALTER TABLE "Produtos" ADD COLUMN     "precoPlantaExige" TEXT[];
