-- Tokens separados em entrada, saída e cache, para dar para calcular o custo depois: cada tipo
-- tem um preço. tokensCache é a parte da entrada lida do cache. A soma antiga não dá para separar.
ALTER TABLE "Turns" DROP COLUMN "tokens",
  ADD COLUMN "tokensEntrada" INTEGER,
  ADD COLUMN "tokensSaida" INTEGER,
  ADD COLUMN "tokensCache" INTEGER;
