-- Modelos de atendimento, etapa 1: o que a conversa já respondeu, por objetivo da definição.
-- O motor aponta o próximo objetivo a partir destas respostas. Nada lê a tabela ainda.
-- CreateTable
CREATE TABLE "RespostasObjetivo" (
    "id" UUID NOT NULL,
    "conversaId" UUID NOT NULL,
    "chave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RespostasObjetivo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RespostasObjetivo_conversaId_chave_key" ON "RespostasObjetivo"("conversaId", "chave");

-- AddForeignKey
ALTER TABLE "RespostasObjetivo" ADD CONSTRAINT "RespostasObjetivo_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "Conversas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
