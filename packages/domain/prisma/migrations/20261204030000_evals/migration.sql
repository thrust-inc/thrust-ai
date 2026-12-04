-- Resultados das evals do agente (plano, seção Evals): globais, sem tenantId.
-- CreateTable
CREATE TABLE "ExecucoesEval" (
    "id" UUID NOT NULL,
    "iniciadaEm" TIMESTAMPTZ(3) NOT NULL,
    "terminadaEm" TIMESTAMPTZ(3),
    "promptVersion" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "modeloJuiz" TEXT NOT NULL,
    "commit" TEXT NOT NULL,
    "rodadaPor" TEXT NOT NULL,
    "repeticoes" INTEGER NOT NULL DEFAULT 3,
    "tokensEntrada" INTEGER NOT NULL DEFAULT 0,
    "tokensSaida" INTEGER NOT NULL DEFAULT 0,
    "tokensCacheLido" INTEGER NOT NULL DEFAULT 0,
    "tokensCacheGravado" INTEGER NOT NULL DEFAULT 0,
    "tokensEntradaJuiz" INTEGER NOT NULL DEFAULT 0,
    "tokensSaidaJuiz" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ExecucoesEval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultadosEval" (
    "id" UUID NOT NULL,
    "execucaoId" UUID NOT NULL,
    "suite" TEXT NOT NULL,
    "caso" TEXT NOT NULL,
    "produto" TEXT NOT NULL,
    "repeticao" INTEGER NOT NULL,
    "passou" BOOLEAN NOT NULL,
    "conversa" JSONB NOT NULL,
    "verificacoes" JSONB NOT NULL,
    "estadoFinal" JSONB,
    "erro" TEXT,
    "tokensEntrada" INTEGER NOT NULL DEFAULT 0,
    "tokensSaida" INTEGER NOT NULL DEFAULT 0,
    "tokensCacheLido" INTEGER NOT NULL DEFAULT 0,
    "tokensCacheGravado" INTEGER NOT NULL DEFAULT 0,
    "tokensEntradaJuiz" INTEGER NOT NULL DEFAULT 0,
    "tokensSaidaJuiz" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ResultadosEval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExecucoesEval_iniciadaEm_idx" ON "ExecucoesEval"("iniciadaEm");

-- CreateIndex
CREATE UNIQUE INDEX "ResultadosEval_execucaoId_suite_caso_produto_repeticao_key" ON "ResultadosEval"("execucaoId", "suite", "caso", "produto", "repeticao");

-- AddForeignKey
ALTER TABLE "ResultadosEval" ADD CONSTRAINT "ResultadosEval_execucaoId_fkey" FOREIGN KEY ("execucaoId") REFERENCES "ExecucoesEval"("id") ON DELETE CASCADE ON UPDATE CASCADE;

