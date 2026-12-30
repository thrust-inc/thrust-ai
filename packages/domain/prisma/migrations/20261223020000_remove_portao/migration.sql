-- O portão de triagem saiu com os modelos de atendimento, e desde a etapa do painel nada lê as
-- colunas dele. O que o lead respondeu ao portão continua nas mensagens da conversa. As restrições
-- "portao com pergunta" de Produtos e WaAccounts saem junto com as colunas.
-- AlterTable
ALTER TABLE "Conversas"
  DROP COLUMN "etapaPortao",
  DROP COLUMN "tentativasPortao",
  DROP COLUMN "perguntaPortao",
  DROP COLUMN "respostaPortao",
  DROP COLUMN "nomeOferecidoPortao",
  DROP COLUMN "motivoAberturaPortao",
  DROP COLUMN "dataAberturaPortao";

-- AlterTable
ALTER TABLE "Turns"
  DROP COLUMN "tokensPortaoEntrada",
  DROP COLUMN "tokensPortaoSaida",
  DROP COLUMN "modeloPortao";

-- AlterTable
ALTER TABLE "Produtos" DROP COLUMN "portao", DROP COLUMN "perguntaPortao";

-- AlterTable
ALTER TABLE "WaAccounts" DROP COLUMN "portao", DROP COLUMN "perguntaPortao";

-- DropEnum
DROP TYPE "EtapaPortao";

-- DropEnum
DROP TYPE "MotivoAberturaPortao";
