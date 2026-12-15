-- Busca da mídia pelo painel: o áudio ou a imagem que o turno não guardou (o Controle pulou o
-- agente) só é baixado da Meta quando a equipe pede. As datas dizem se a busca está em curso ou falhou.
-- AlterTable
ALTER TABLE "Midias" ADD COLUMN     "buscaPedidaEm" TIMESTAMPTZ(3),
ADD COLUMN     "buscaFalhouEm" TIMESTAMPTZ(3);
