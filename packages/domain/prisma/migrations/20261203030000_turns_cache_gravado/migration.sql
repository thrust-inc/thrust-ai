-- A gravação no cache tem preço próprio (GPT-5.6 em diante): os tokens gravados ficam ao lado dos lidos.
ALTER TABLE "Turns" RENAME COLUMN "tokensCache" TO "tokensCacheLido";
ALTER TABLE "Turns" ADD COLUMN "tokensCacheGravado" INTEGER;
