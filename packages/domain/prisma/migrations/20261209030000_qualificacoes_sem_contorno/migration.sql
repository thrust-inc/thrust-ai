-- Requisitos contornáveis que o lead disse não ter como contornar, por produto (A36).
-- AlterTable
ALTER TABLE "Qualificacoes" ADD COLUMN     "requisitosSemContorno" TEXT[] DEFAULT ARRAY[]::TEXT[];
