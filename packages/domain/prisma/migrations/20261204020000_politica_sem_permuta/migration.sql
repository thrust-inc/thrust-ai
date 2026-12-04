-- Permuta não é política do catálogo: nenhum material trata dela, e ela tinha entrado por suposição.
DELETE FROM "PoliticasProduto" WHERE "tipo" = 'permuta';
ALTER TYPE "TipoPolitica" RENAME TO "TipoPolitica_old";
CREATE TYPE "TipoPolitica" AS ENUM ('locacao_temporada', 'composicao_renda', 'vagas', 'usos_permitidos');
ALTER TABLE "PoliticasProduto" ALTER COLUMN "tipo" TYPE "TipoPolitica" USING "tipo"::text::"TipoPolitica";
DROP TYPE "TipoPolitica_old";
