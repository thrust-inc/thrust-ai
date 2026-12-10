-- Destino do evento da Meta (A44). Cada momento da conversa gera um evento de mensagens, que serve
-- à otimização das campanhas, e um offline, com o telefone do lead em hash, que serve aos públicos.
-- CreateEnum
CREATE TYPE "DestinoEventoMeta" AS ENUM ('mensagens', 'offline');

-- AlterTable
ALTER TABLE "EventosMeta" ADD COLUMN     "destino" "DestinoEventoMeta" NOT NULL DEFAULT 'mensagens';
