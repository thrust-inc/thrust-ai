-- O gancho ia ao contexto da agente sem nenhuma orientação de uso, e a persona ficou como dado do
-- anúncio, sem efeito no atendimento. Saem o gancho do anúncio e o gancho padrão da persona.
-- AlterTable
ALTER TABLE "AnunciosMeta" DROP COLUMN "gancho";

-- AlterTable
ALTER TABLE "PerfisComprador" DROP COLUMN "ganchoPadrao";
