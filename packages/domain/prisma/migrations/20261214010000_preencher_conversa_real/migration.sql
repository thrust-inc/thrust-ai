-- A48: as datas das conversas que já existiam. Não muda conversaReal, para não liberar nudge, e não
-- cria evento da Meta: o LeadSubmitted delas já saiu na primeira mensagem.

-- A mais antiga entre os dados do lead, a qualificação e a visita. LEAST ignora o que está vazio.
UPDATE "Conversas" c
   SET "dataConversaReal" = COALESCE(
         LEAST(
           (SELECT min(d."createdAt") FROM "DadosLead" d WHERE d."leadId" = c."leadId"),
           (SELECT min(q."createdAt") FROM "Qualificacoes" q WHERE q."leadId" = c."leadId"),
           (SELECT min(v."createdAt") FROM "Visitas" v WHERE v."conversaId" = c.id)
         ),
         CASE WHEN c."conversaReal" THEN c."updatedAt" END
       )
 WHERE c."dataConversaReal" IS NULL;

UPDATE "Conversas" c
   SET "dataPrimeiraPassagem" = COALESCE(
         (SELECT min(e."createdAt") FROM "Eventos" e
           WHERE e.entidade = 'Conversas' AND e."entidadeId" = c.id::text
             AND e.tipo IN ('handoff', 'conversa_assumida')),
         CASE WHEN c.status = 'com_humano' THEN c."updatedAt" END
       )
 WHERE c."dataPrimeiraPassagem" IS NULL;
