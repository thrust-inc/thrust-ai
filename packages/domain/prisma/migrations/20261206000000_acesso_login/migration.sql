-- Login do painel (plano, etapa 5, B2). A senha sai de Users e passa a ficar em Contas, no formato
-- do Better Auth; a sessão e o limite de tentativas por IP ficam no banco. Users não tinha linhas:
-- os usuários entram por seed, que só existe a partir desta migration.
-- AlterTable
ALTER TABLE "Users" DROP COLUMN "senhaHash",
ADD COLUMN     "emailVerificado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "imagem" TEXT;

-- CreateTable
CREATE TABLE "Sessoes" (
    "id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "expiraEm" TIMESTAMPTZ(3) NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Sessoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contas" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "contaId" TEXT NOT NULL,
    "provedorId" TEXT NOT NULL,
    "senha" TEXT,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMPTZ(3),
    "refreshTokenExpiresAt" TIMESTAMPTZ(3),
    "scope" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Contas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Verificacoes" (
    "id" UUID NOT NULL,
    "identificador" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "expiraEm" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Verificacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LimitesTaxa" (
    "id" UUID NOT NULL,
    "chave" TEXT NOT NULL,
    "contagem" INTEGER NOT NULL,
    "ultimaRequisicao" BIGINT NOT NULL,

    CONSTRAINT "LimitesTaxa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Sessoes_token_key" ON "Sessoes"("token");

-- CreateIndex
CREATE INDEX "Sessoes_userId_idx" ON "Sessoes"("userId");

-- CreateIndex
CREATE INDEX "Contas_userId_idx" ON "Contas"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Contas_provedorId_contaId_key" ON "Contas"("provedorId", "contaId");

-- CreateIndex
CREATE INDEX "Verificacoes_identificador_idx" ON "Verificacoes"("identificador");

-- CreateIndex
CREATE UNIQUE INDEX "LimitesTaxa_chave_key" ON "LimitesTaxa"("chave");

-- AddForeignKey
ALTER TABLE "Sessoes" ADD CONSTRAINT "Sessoes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contas" ADD CONSTRAINT "Contas_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
