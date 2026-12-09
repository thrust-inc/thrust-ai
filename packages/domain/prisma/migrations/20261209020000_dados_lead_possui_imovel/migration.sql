-- O lead tem imóvel próprio? Só reprova no produto que exige não ter (criteriosQualificacao.semImovelProprio).
-- AlterTable
ALTER TABLE "DadosLead" ADD COLUMN     "possuiImovel" BOOLEAN;
