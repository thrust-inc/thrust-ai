-- B9: o modelo marca o interesse real com os sinais que observou; o DOMAIN confere a regra.
CREATE TYPE "SinalInteresse" AS ENUM ('prazo', 'recursos', 'motivacao', 'decisao', 'perguntas_comprador', 'visita');
ALTER TABLE "Qualificacoes" ADD COLUMN "sinaisInteresse" "SinalInteresse"[];
ALTER TABLE "Qualificacoes" ADD COLUMN "dataMarcacaoInteresse" TIMESTAMPTZ(3);
-- A21: o uso pretendido entra no enquadramento.
ALTER TABLE "DadosLead" ADD COLUMN "usoPretendido" "UsoImovel";
