-- Modelos de atendimento, etapa 6: as retomadas de cada modelo, no lugar dos nudges fixos de 2 h.
-- Ficam no banco, e não no arquivo da definição, porque mudam pelo painel, sem deploy.
-- CreateTable
CREATE TABLE "Retomadas" (
    "id" UUID NOT NULL,
    "modelo" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "prazoMinutos" INTEGER NOT NULL,
    "template" TEXT,
    "orientacao" TEXT,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Retomadas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Retomadas_modelo_ordem_key" ON "Retomadas"("modelo", "ordem");

-- A configuração inicial do MCMV, como está no plano.
INSERT INTO "Retomadas" ("id", "modelo", "ordem", "prazoMinutos", "template", "orientacao", "updatedAt") VALUES
  (gen_random_uuid(), 'mcmv', 1, 1200, 'retomada_1', 'Retomar a dúvida que ficou aberta e convidar para a visita', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'mcmv', 2, 4320, 'retomada_2', NULL, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'mcmv', 3, 10080, 'retomada_3', NULL, CURRENT_TIMESTAMP);
