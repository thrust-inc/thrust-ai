-- A qualificação passou a ser só o status que o motor grava pela regra da definição do modelo de
-- atendimento. O resumo, a persona, a intenção, os sinais de interesse e os outros campos que a
-- agente de antes preenchia não são mais gravados nem lidos. A chave estrangeira da persona sai
-- junto com a coluna dela.
-- AlterTable
ALTER TABLE "Qualificacoes"
  DROP COLUMN "requisitosSemContorno",
  DROP COLUMN "perfilCompradorId",
  DROP COLUMN "categoriasElegiveis",
  DROP COLUMN "enquadramentoAConfirmar",
  DROP COLUMN "sinaisInteresse",
  DROP COLUMN "dataMarcacaoInteresse",
  DROP COLUMN "saidaMarcacao",
  DROP COLUMN "tipologiaInteresse",
  DROP COLUMN "nivelIntencao",
  DROP COLUMN "objecoes",
  DROP COLUMN "valoriza",
  DROP COLUMN "pontosVerificar",
  DROP COLUMN "abordagemSugerida",
  DROP COLUMN "resumo",
  DROP COLUMN "extras";

-- DropEnum
DROP TYPE "NivelIntencao";

-- DropEnum
DROP TYPE "SinalInteresse";

-- DropEnum
DROP TYPE "SaidaMarcacao";
