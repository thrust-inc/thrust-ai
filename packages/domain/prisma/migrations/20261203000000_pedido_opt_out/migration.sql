-- B7: o opt-out exige confirmação do lead. O pedido fica registrado até a resposta.
ALTER TABLE "Conversas" ADD COLUMN "dataPedidoOptOut" TIMESTAMPTZ(3);
