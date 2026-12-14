-- A46: portão de triagem. Duas perguntas fixas antes do agente, com a chave no produto ou no número.
CREATE TYPE "EtapaPortao" AS ENUM ('pendente', 'pergunta', 'nome', 'aberto');
CREATE TYPE "MotivoAberturaPortao" AS ENUM ('respondeu', 'pergunta_concreta', 'outro_pedido', 'verificador_falhou', 'equipe');

-- As conversas que já existem ficam com o portão aberto; as novas nascem pendentes.
ALTER TABLE "Conversas" ADD COLUMN "etapaPortao" "EtapaPortao" NOT NULL DEFAULT 'aberto',
ADD COLUMN "tentativasPortao" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "perguntaPortao" TEXT,
ADD COLUMN "respostaPortao" TEXT,
ADD COLUMN "nomeOferecidoPortao" TEXT,
ADD COLUMN "motivoAberturaPortao" "MotivoAberturaPortao",
ADD COLUMN "dataAberturaPortao" TIMESTAMPTZ(3);
ALTER TABLE "Conversas" ALTER COLUMN "etapaPortao" SET DEFAULT 'pendente';

ALTER TABLE "Leads" ADD COLUMN "nomePreferido" TEXT;

ALTER TABLE "Produtos" ADD COLUMN "portao" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "perguntaPortao" TEXT,
ADD COLUMN "mensagensProntas" TEXT[];
ALTER TABLE "WaAccounts" ADD COLUMN "portao" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "perguntaPortao" TEXT;

-- Ligado sem pergunta, o lead receberia uma mensagem pela metade.
ALTER TABLE "Produtos" ADD CONSTRAINT "Produtos_portao_com_pergunta" CHECK (NOT "portao" OR COALESCE(btrim("perguntaPortao"), '') <> '');
ALTER TABLE "WaAccounts" ADD CONSTRAINT "WaAccounts_portao_com_pergunta" CHECK (NOT "portao" OR COALESCE(btrim("perguntaPortao"), '') <> '');

-- A mensagem que o WhatsApp deixa pronta para o lead enviar, lida do anúncio.
ALTER TABLE "AnunciosMeta" ADD COLUMN "mensagemPronta" TEXT;

-- O verificador é outro modelo, com outro preço: os tokens dele não se somam aos do agente.
ALTER TABLE "Turns" ADD COLUMN "tokensPortaoEntrada" INTEGER,
ADD COLUMN "tokensPortaoSaida" INTEGER,
ADD COLUMN "modeloPortao" TEXT;
