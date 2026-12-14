-- A47 e A48: quando a conversa virou real pela primeira vez, em que turno foi marcada por último e
-- quando passou pela equipe pela primeira vez. Os eventos da Meta e as abas do painel usam as datas.
ALTER TABLE "Conversas" ADD COLUMN "dataConversaReal" TIMESTAMPTZ(3),
ADD COLUMN "turnoConversaReal" UUID,
ADD COLUMN "dataPrimeiraPassagem" TIMESTAMPTZ(3);
