-- O rótulo do atendente preenchia a variável {{atendente}} dos templates de visita e ia ao contexto
-- da agente. Nenhum template usa mais a variável, e a definição do modelo de atendimento já diz
-- quem é o especialista e quem é o corretor.
-- AlterTable
ALTER TABLE "Produtos" DROP COLUMN "rotuloAtendente";

-- AlterTable
ALTER TABLE "PerfisComprador" DROP COLUMN "rotuloAtendente";
