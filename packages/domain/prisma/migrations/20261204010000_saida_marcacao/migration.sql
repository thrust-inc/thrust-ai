-- B9: os sinais ficam guardados quando a marcação sai; o motivo da saída vai ao contexto.
CREATE TYPE "SaidaMarcacao" AS ENUM ('curiosidade', 'compatibilidade');
ALTER TABLE "Qualificacoes" ADD COLUMN "saidaMarcacao" "SaidaMarcacao";
