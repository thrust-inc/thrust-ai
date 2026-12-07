-- Assuntos reservados do produto: o que o agente sabe e não diz ao lead.
-- AlterTable
ALTER TABLE "Produtos" ADD COLUMN     "assuntosReservados" JSONB NOT NULL DEFAULT '[]';
