-- Módulo de usuários: convites por e-mail e papéis por tenant. O convite guarda só o hash do
-- token, e cada tenant tem um papel administrador, que não é editável.
-- CreateEnum
CREATE TYPE "StatusConvite" AS ENUM ('pendente', 'aceito', 'revogado');

-- AlterTable
ALTER TABLE "Roles" ADD COLUMN     "administrador" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Convites" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "roleId" UUID,
    "email" TEXT NOT NULL,
    "nome" TEXT,
    "status" "StatusConvite" NOT NULL DEFAULT 'pendente',
    "tokenHash" TEXT,
    "expiraEm" TIMESTAMPTZ(3),
    "envios" INTEGER NOT NULL DEFAULT 0,
    "enviadoEm" TIMESTAMPTZ(3),
    "falhaEnvio" TEXT,
    "convidadoPorUserId" UUID NOT NULL,
    "aceitoEm" TIMESTAMPTZ(3),
    "aceitoPorUserId" UUID,
    "revogadoEm" TIMESTAMPTZ(3),
    "revogadoPorUserId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Convites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Convites_tokenHash_key" ON "Convites"("tokenHash");

-- CreateIndex
CREATE INDEX "Convites_tenantId_status_idx" ON "Convites"("tenantId", "status");

-- CreateIndex
CREATE INDEX "Convites_email_idx" ON "Convites"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Convites_tenantId_email_pendente_key" ON "Convites"("tenantId", "email") WHERE ("status" = 'pendente');

-- CreateIndex
CREATE UNIQUE INDEX "Roles_tenantId_nome_key" ON "Roles"("tenantId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "Roles_tenantId_administrador_key" ON "Roles"("tenantId") WHERE ("administrador" = true);

-- AddForeignKey
ALTER TABLE "Convites" ADD CONSTRAINT "Convites_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Convites" ADD CONSTRAINT "Convites_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Convites" ADD CONSTRAINT "Convites_convidadoPorUserId_fkey" FOREIGN KEY ("convidadoPorUserId") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Convites" ADD CONSTRAINT "Convites_aceitoPorUserId_fkey" FOREIGN KEY ("aceitoPorUserId") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Convites" ADD CONSTRAINT "Convites_revogadoPorUserId_fkey" FOREIGN KEY ("revogadoPorUserId") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- O papel do sistema que já existe passa a ser o administrador da plataforma.
UPDATE "Roles" SET "administrador" = true WHERE "tenantId" IS NULL AND "nome" = 'admin_thrust';
