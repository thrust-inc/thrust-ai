-- A49: a equipe manda de volta para a Triagem uma conversa da aba Conversas. A marca fica por cima das
-- datas da A47 e da A48, que não voltam a vazio, até a conversa virar real de novo ou ir para a equipe.
ALTER TABLE "Conversas" ADD COLUMN "dataEnvioTriagem" TIMESTAMPTZ(3);
