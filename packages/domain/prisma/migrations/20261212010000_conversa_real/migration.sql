-- A45: o nudge só sai para a conversa em que o lead conversou de fato. O agente marca ao responder.
ALTER TABLE "Conversas" ADD COLUMN "conversaReal" BOOLEAN NOT NULL DEFAULT false;
