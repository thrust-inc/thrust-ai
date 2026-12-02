-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TipoTenant" AS ENUM ('plataforma', 'incorporadora', 'imobiliaria', 'corretor');

-- CreateEnum
CREATE TYPE "AtorEvento" AS ENUM ('agente', 'usuario', 'sistema');

-- CreateEnum
CREATE TYPE "MotivoAcesso" AS ENUM ('qualificado', 'agendou', 'compartilhado');

-- CreateEnum
CREATE TYPE "StatusConversa" AS ENUM ('ativa', 'com_humano', 'encerrada');

-- CreateEnum
CREATE TYPE "MotivoParada" AS ENUM ('sem_resposta', 'desqualificado', 'qualificado_sem_visita', 'visita_sem_avanco', 'opt_out');

-- CreateEnum
CREATE TYPE "DirecaoMensagem" AS ENUM ('entrada', 'saida');

-- CreateEnum
CREATE TYPE "OrigemMensagem" AS ENUM ('lead', 'agente', 'template', 'fallback', 'humano', 'sistema');

-- CreateEnum
CREATE TYPE "StatusMensagem" AS ENUM ('pendente', 'enviando', 'enviada', 'falhou', 'incerta');

-- CreateEnum
CREATE TYPE "StatusEntrega" AS ENUM ('enviada', 'entregue', 'lida', 'falhou');

-- CreateEnum
CREATE TYPE "DirecaoMidia" AS ENUM ('recebida', 'enviada');

-- CreateEnum
CREATE TYPE "TriggerTurn" AS ENUM ('mensagem_lead', 'nudge', 'confirmacao', 'lembrete', 'verificacao');

-- CreateEnum
CREATE TYPE "StatusTurn" AS ENUM ('pendente', 'rodando', 'ok', 'falhou', 'substituido');

-- CreateEnum
CREATE TYPE "StatusEventoMeta" AS ENUM ('pendente', 'enviado', 'erro', 'nao_enviavel');

-- CreateEnum
CREATE TYPE "TipoNotificacao" AS ENUM ('handoff', 'visita_nova');

-- CreateEnum
CREATE TYPE "StatusProduto" AS ENUM ('rascunho', 'ativo', 'pausado', 'encerrado');

-- CreateEnum
CREATE TYPE "EstagioObra" AS ENUM ('pre_lancamento', 'lancamento', 'em_obra', 'pronto');

-- CreateEnum
CREATE TYPE "StatusTipologia" AS ENUM ('disponivel', 'esgotada');

-- CreateEnum
CREATE TYPE "StatusPerfilComprador" AS ENUM ('ativa', 'pausada', 'bloqueada');

-- CreateEnum
CREATE TYPE "TipoNota" AS ENUM ('fato', 'diferencial', 'objecao', 'restricao', 'proibido', 'faq', 'pendencia');

-- CreateEnum
CREATE TYPE "StatusValidacao" AS ENUM ('validado', 'a_validar');

-- CreateEnum
CREATE TYPE "Exposicao" AS ENUM ('proativo', 'reativo', 'interno');

-- CreateEnum
CREATE TYPE "TipoPolitica" AS ENUM ('locacao_temporada', 'composicao_renda', 'permuta', 'vagas', 'usos_permitidos');

-- CreateEnum
CREATE TYPE "UsoImovel" AS ENUM ('moradia', 'locacao_tradicional', 'locacao_temporada');

-- CreateEnum
CREATE TYPE "FormatoAtendimento" AS ENUM ('visita_presencial', 'reuniao_online');

-- CreateEnum
CREATE TYPE "RegraRenda" AS ENUM ('sempre', 'se_financiado');

-- CreateEnum
CREATE TYPE "FormaPagamento" AS ENUM ('a_vista', 'financiado', 'a_definir');

-- CreateEnum
CREATE TYPE "NivelIntencao" AS ENUM ('alto', 'medio', 'baixo');

-- CreateEnum
CREATE TYPE "StatusVisita" AS ENUM ('agendada', 'realizada', 'nao_compareceu', 'cancelada', 'sem_resultado');

-- CreateEnum
CREATE TYPE "OrigemResultado" AS ENUM ('lead', 'equipe');

-- CreateEnum
CREATE TYPE "Resultado" AS ENUM ('realizada', 'nao_compareceu', 'cancelada', 'nao_informado');

-- CreateEnum
CREATE TYPE "Impressao" AS ENUM ('positiva', 'duvida', 'negativa');

-- CreateEnum
CREATE TYPE "Finalidade" AS ENUM ('morar', 'investir', 'base_na_cidade', 'uso_misto');

-- CreateEnum
CREATE TYPE "StatusQualificacao" AS ENUM ('em_andamento', 'qualificado', 'desqualificado');

-- CreateEnum
CREATE TYPE "OrigemQualificacao" AS ENUM ('agente', 'equipe', 'manual');

-- CreateTable
CREATE TABLE "Tenants" (
    "id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoTenant" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Users" (
    "id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "senhaHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantUsers" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TenantUsers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Roles" (
    "id" UUID NOT NULL,
    "tenantId" UUID,
    "nome" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permissions" (
    "id" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "chave" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Eventos" (
    "id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "entidade" TEXT NOT NULL,
    "entidadeId" TEXT NOT NULL,
    "ator" "AtorEvento" NOT NULL,
    "userId" UUID,
    "dados" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaAccounts" (
    "id" UUID NOT NULL,
    "wabaId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "datasetId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WaAccounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Leads" (
    "id" UUID NOT NULL,
    "telefone" TEXT,
    "bsuid" TEXT,
    "nomePerfil" TEXT,
    "nomeCompleto" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcessosLead" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "motivo" "MotivoAcesso" NOT NULL,
    "produtoId" UUID NOT NULL,
    "concedidoPor" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AcessosLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversas" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "waAccountId" UUID NOT NULL,
    "status" "StatusConversa" NOT NULL DEFAULT 'ativa',
    "dataUltimaEntrada" TIMESTAMPTZ(3),
    "dataOptOut" TIMESTAMPTZ(3),
    "atribuicaoAtivaId" UUID,
    "produtoAtivoId" UUID,
    "motivoParada" "MotivoParada",
    "dataParada" TIMESTAMPTZ(3),
    "nudgesEnviados" INTEGER NOT NULL DEFAULT 0,
    "dataUltimoNudge" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Conversas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AtribuicoesAnuncio" (
    "id" UUID NOT NULL,
    "conversaId" UUID NOT NULL,
    "anuncioId" UUID NOT NULL,
    "ctwaClid" TEXT,
    "sourceId" TEXT NOT NULL,
    "dataReferral" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AtribuicoesAnuncio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mensagens" (
    "id" UUID NOT NULL,
    "conversaId" UUID NOT NULL,
    "turnId" UUID,
    "templateId" UUID,
    "direcao" "DirecaoMensagem" NOT NULL,
    "origem" "OrigemMensagem" NOT NULL,
    "texto" TEXT,
    "waMessageId" TEXT,
    "dataWhatsapp" TIMESTAMPTZ(3),
    "status" "StatusMensagem",
    "lockedUntil" TIMESTAMPTZ(3),
    "statusEntrega" "StatusEntrega",
    "codigoErro" TEXT,
    "interna" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Mensagens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventosEntrada" (
    "id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "dataRecebimento" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dataProcessamento" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventosEntrada_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Midias" (
    "id" UUID NOT NULL,
    "direcao" "DirecaoMidia" NOT NULL,
    "produtoId" UUID,
    "tipologiaId" UUID,
    "mensagemId" UUID,
    "tipo" TEXT NOT NULL,
    "mime" TEXT,
    "tamanho" INTEGER,
    "storageKey" TEXT,
    "waMediaId" TEXT,
    "descricao" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Midias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Turns" (
    "id" UUID NOT NULL,
    "conversaId" UUID NOT NULL,
    "visitaId" UUID,
    "trigger" "TriggerTurn" NOT NULL,
    "status" "StatusTurn" NOT NULL DEFAULT 'pendente',
    "runAt" TIMESTAMPTZ(3) NOT NULL,
    "primeiraMensagemEm" TIMESTAMPTZ(3),
    "startedAt" TIMESTAMPTZ(3),
    "lockedBy" TEXT,
    "lockedUntil" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "tokens" INTEGER,
    "cost" DECIMAL(12,6),
    "promptVersion" TEXT,
    "modelo" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Turns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ToolCalls" (
    "id" UUID NOT NULL,
    "turnId" UUID NOT NULL,
    "callId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "args" JSONB NOT NULL,
    "result" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ToolCalls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Templates" (
    "id" UUID NOT NULL,
    "waAccountId" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "idioma" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "variaveis" JSONB,
    "statusAprovacao" TEXT NOT NULL,
    "finalidade" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventosMeta" (
    "id" UUID NOT NULL,
    "conversaId" UUID NOT NULL,
    "atribuicaoId" UUID NOT NULL,
    "eventName" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventTime" TIMESTAMPTZ(3) NOT NULL,
    "status" "StatusEventoMeta" NOT NULL DEFAULT 'pendente',
    "lastResponse" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventosMeta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notificacoes" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "conversaId" UUID NOT NULL,
    "visitaId" UUID,
    "tipo" "TipoNotificacao" NOT NULL,
    "payload" JSONB,
    "vistaEm" TIMESTAMPTZ(3),
    "vistaPor" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Notificacoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Produtos" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "status" "StatusProduto" NOT NULL DEFAULT 'rascunho',
    "descricao" TEXT,
    "endereco" TEXT,
    "bairro" TEXT,
    "cidade" TEXT,
    "uf" TEXT,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "fusoHorario" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "estagioObra" "EstagioObra",
    "dataPrevisaoEntrega" DATE,
    "rendaMinima" DECIMAL(12,2),
    "entradaMinima" DECIMAL(12,2),
    "financiamentosAceitos" TEXT[],
    "regioesAtendidas" TEXT[],
    "prazoMaximoMeses" INTEGER,
    "siteUrl" TEXT,
    "rotuloAtendente" TEXT,
    "formatosAtendimento" "FormatoAtendimento"[],
    "criteriosQualificacao" JSONB,
    "faixasRenda" JSONB,
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Produtos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tipologias" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "dormitorios" INTEGER NOT NULL,
    "suites" INTEGER,
    "areaMinM2" DECIMAL(8,2),
    "areaMaxM2" DECIMAL(8,2),
    "precoMin" DECIMAL(12,2),
    "precoMax" DECIMAL(12,2),
    "parcelaMin" DECIMAL(12,2),
    "rendaMinima" DECIMAL(12,2),
    "unidadesDisponiveis" INTEGER,
    "dataAtualizacaoUnidades" TIMESTAMPTZ(3),
    "status" "StatusTipologia" NOT NULL DEFAULT 'disponivel',
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Tipologias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategoriasUnidade" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "rotuloCliente" TEXT NOT NULL,
    "tetoRendaSm" DECIMAL(6,2),
    "usosPermitidos" "UsoImovel"[],
    "statusUsos" "StatusValidacao" NOT NULL DEFAULT 'a_validar',
    "precoMin" DECIMAL(12,2),
    "observacao" TEXT,
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CategoriasUnidade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PoliticasProduto" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "tipo" "TipoPolitica" NOT NULL,
    "valor" JSONB NOT NULL,
    "textoCliente" TEXT,
    "status" "StatusValidacao" NOT NULL DEFAULT 'a_validar',
    "exposicao" "Exposicao" NOT NULL,
    "observacao" TEXT,
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PoliticasProduto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerfisComprador" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "padrao" BOOLEAN NOT NULL DEFAULT false,
    "status" "StatusPerfilComprador" NOT NULL DEFAULT 'ativa',
    "hipotese" TEXT,
    "tom" TEXT,
    "emojisMaximo" INTEGER,
    "anguloConexao" TEXT,
    "ganchoPadrao" TEXT,
    "descobrirAntesDoConvite" TEXT[],
    "limitePerguntasAntesDoConvite" INTEGER,
    "regraRenda" "RegraRenda",
    "perguntasComplementares" TEXT[],
    "camposHandoffExtras" TEXT[],
    "armadilhas" TEXT[],
    "argumentosLocais" TEXT[],
    "exemplosFala" TEXT[],
    "tipologiasFoco" TEXT[],
    "categoriasElegiveis" TEXT[],
    "formatosAtendimento" "FormatoAtendimento"[],
    "instrucoesPorPolitica" JSONB,
    "rotuloAtendente" TEXT,
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PerfisComprador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotasProduto" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "tipologiaId" UUID,
    "tipo" "TipoNota" NOT NULL,
    "tema" TEXT,
    "titulo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "perguntaAntes" TEXT,
    "status" "StatusValidacao" NOT NULL DEFAULT 'a_validar',
    "exposicao" "Exposicao" NOT NULL,
    "fonte" TEXT,
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NotasProduto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnunciosMeta" (
    "id" UUID NOT NULL,
    "sourceId" TEXT NOT NULL,
    "nome" TEXT,
    "produtoId" UUID,
    "perfilCompradorId" UUID,
    "gancho" TEXT,
    "textoAnuncio" TEXT,
    "cta" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AnunciosMeta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JanelasVisita" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "diaSemana" INTEGER NOT NULL,
    "horaInicio" TIME(0) NOT NULL,
    "horaFim" TIME(0) NOT NULL,
    "duracaoSlotMin" INTEGER NOT NULL DEFAULT 60,
    "capacidade" INTEGER,
    "createdBy" UUID,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "JanelasVisita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloqueiosVisita" (
    "id" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fim" TIMESTAMPTZ(3) NOT NULL,
    "motivo" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BloqueiosVisita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visitas" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "conversaId" UUID NOT NULL,
    "dataHora" TIMESTAMPTZ(3) NOT NULL,
    "status" "StatusVisita" NOT NULL DEFAULT 'agendada',
    "agendadaPor" UUID,
    "dataEnvioConfirmacao" TIMESTAMPTZ(3),
    "dataEnvioLembrete" TIMESTAMPTZ(3),
    "dataEnvioVerificacao1" TIMESTAMPTZ(3),
    "dataEnvioVerificacao2" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Visitas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultadosVisita" (
    "id" UUID NOT NULL,
    "visitaId" UUID NOT NULL,
    "origem" "OrigemResultado" NOT NULL,
    "resultado" "Resultado" NOT NULL,
    "impressao" "Impressao",
    "motivo" TEXT,
    "relatadoPor" UUID,
    "dataRelato" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ResultadosVisita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DadosLead" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "finalidade" "Finalidade",
    "paraQuem" TEXT,
    "motivacao" TEXT,
    "situacaoMoradia" TEXT,
    "regioes" TEXT[],
    "renda" DECIMAL(12,2),
    "rendaMinSm" DECIMAL(6,2),
    "rendaMaxSm" DECIMAL(6,2),
    "rendaRecusada" BOOLEAN NOT NULL DEFAULT false,
    "parcela" DECIMAL(12,2),
    "prazoMeses" INTEGER,
    "formaPagamento" "FormaPagamento",
    "fgtsOuEntrada" TEXT,
    "quemDecideJunto" TEXT,
    "financiamento" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DadosLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Qualificacoes" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "produtoId" UUID NOT NULL,
    "status" "StatusQualificacao" NOT NULL DEFAULT 'em_andamento',
    "motivoDesqualificacao" TEXT,
    "perfilCompradorId" UUID,
    "categoriasElegiveis" TEXT[],
    "enquadramentoAConfirmar" BOOLEAN NOT NULL DEFAULT false,
    "tipologiaInteresse" TEXT,
    "nivelIntencao" "NivelIntencao",
    "objecoes" JSONB,
    "valoriza" TEXT,
    "pontosVerificar" TEXT[],
    "abordagemSugerida" TEXT,
    "resumo" TEXT,
    "extras" JSONB,
    "origem" "OrigemQualificacao" NOT NULL DEFAULT 'agente',
    "qualificadoPor" UUID,
    "motivoManual" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Qualificacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Users_email_key" ON "Users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "TenantUsers_userId_tenantId_key" ON "TenantUsers"("userId", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Permissions_roleId_chave_key" ON "Permissions"("roleId", "chave");

-- CreateIndex
CREATE INDEX "Eventos_entidade_entidadeId_idx" ON "Eventos"("entidade", "entidadeId");

-- CreateIndex
CREATE UNIQUE INDEX "WaAccounts_phoneNumberId_key" ON "WaAccounts"("phoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX "Leads_telefone_key" ON "Leads"("telefone");

-- CreateIndex
CREATE UNIQUE INDEX "Leads_bsuid_key" ON "Leads"("bsuid");

-- CreateIndex
CREATE INDEX "AcessosLead_tenantId_leadId_idx" ON "AcessosLead"("tenantId", "leadId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversas_atribuicaoAtivaId_key" ON "Conversas"("atribuicaoAtivaId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversas_leadId_waAccountId_key" ON "Conversas"("leadId", "waAccountId");

-- CreateIndex
CREATE INDEX "AtribuicoesAnuncio_conversaId_idx" ON "AtribuicoesAnuncio"("conversaId");

-- CreateIndex
CREATE UNIQUE INDEX "Mensagens_waMessageId_key" ON "Mensagens"("waMessageId");

-- CreateIndex
CREATE INDEX "Mensagens_conversaId_createdAt_idx" ON "Mensagens"("conversaId", "createdAt");

-- CreateIndex
CREATE INDEX "Mensagens_status_lockedUntil_idx" ON "Mensagens"("status", "lockedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "Mensagens_conversaId_enviando_key" ON "Mensagens"("conversaId") WHERE ("status" = 'enviando');

-- CreateIndex
CREATE INDEX "EventosEntrada_dataProcessamento_idx" ON "EventosEntrada"("dataProcessamento");

-- CreateIndex
CREATE INDEX "Turns_status_runAt_idx" ON "Turns"("status", "runAt");

-- CreateIndex
CREATE INDEX "Turns_status_lockedUntil_idx" ON "Turns"("status", "lockedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "Turns_conversaId_pendente_key" ON "Turns"("conversaId") WHERE ("status" = 'pendente');

-- CreateIndex
CREATE UNIQUE INDEX "Turns_conversaId_rodando_key" ON "Turns"("conversaId") WHERE ("status" = 'rodando');

-- CreateIndex
CREATE INDEX "ToolCalls_turnId_idx" ON "ToolCalls"("turnId");

-- CreateIndex
CREATE UNIQUE INDEX "Templates_waAccountId_nome_idioma_key" ON "Templates"("waAccountId", "nome", "idioma");

-- CreateIndex
CREATE UNIQUE INDEX "EventosMeta_eventId_key" ON "EventosMeta"("eventId");

-- CreateIndex
CREATE INDEX "Notificacoes_tenantId_vistaEm_idx" ON "Notificacoes"("tenantId", "vistaEm");

-- CreateIndex
CREATE UNIQUE INDEX "Tipologias_produtoId_id_key" ON "Tipologias"("produtoId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Tipologias_produtoId_codigo_key" ON "Tipologias"("produtoId", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "CategoriasUnidade_produtoId_codigo_key" ON "CategoriasUnidade"("produtoId", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "PoliticasProduto_produtoId_tipo_key" ON "PoliticasProduto"("produtoId", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "PerfisComprador_produtoId_codigo_key" ON "PerfisComprador"("produtoId", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "PerfisComprador_produtoId_id_key" ON "PerfisComprador"("produtoId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PerfisComprador_produtoId_padrao_key" ON "PerfisComprador"("produtoId") WHERE ("padrao" = true);

-- CreateIndex
CREATE INDEX "NotasProduto_produtoId_idx" ON "NotasProduto"("produtoId");

-- CreateIndex
CREATE UNIQUE INDEX "AnunciosMeta_sourceId_key" ON "AnunciosMeta"("sourceId");

-- CreateIndex
CREATE INDEX "JanelasVisita_produtoId_idx" ON "JanelasVisita"("produtoId");

-- CreateIndex
CREATE INDEX "BloqueiosVisita_produtoId_inicio_idx" ON "BloqueiosVisita"("produtoId", "inicio");

-- CreateIndex
CREATE INDEX "Visitas_status_dataHora_idx" ON "Visitas"("status", "dataHora");

-- CreateIndex
CREATE UNIQUE INDEX "Visitas_leadId_produtoId_agendada_key" ON "Visitas"("leadId", "produtoId") WHERE ("status" = 'agendada');

-- CreateIndex
CREATE INDEX "ResultadosVisita_visitaId_idx" ON "ResultadosVisita"("visitaId");

-- CreateIndex
CREATE UNIQUE INDEX "DadosLead_leadId_key" ON "DadosLead"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "Qualificacoes_leadId_produtoId_key" ON "Qualificacoes"("leadId", "produtoId");

-- AddForeignKey
ALTER TABLE "TenantUsers" ADD CONSTRAINT "TenantUsers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantUsers" ADD CONSTRAINT "TenantUsers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantUsers" ADD CONSTRAINT "TenantUsers_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Roles" ADD CONSTRAINT "Roles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Permissions" ADD CONSTRAINT "Permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Eventos" ADD CONSTRAINT "Eventos_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcessosLead" ADD CONSTRAINT "AcessosLead_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcessosLead" ADD CONSTRAINT "AcessosLead_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcessosLead" ADD CONSTRAINT "AcessosLead_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcessosLead" ADD CONSTRAINT "AcessosLead_concedidoPor_fkey" FOREIGN KEY ("concedidoPor") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversas" ADD CONSTRAINT "Conversas_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversas" ADD CONSTRAINT "Conversas_waAccountId_fkey" FOREIGN KEY ("waAccountId") REFERENCES "WaAccounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversas" ADD CONSTRAINT "Conversas_atribuicaoAtivaId_fkey" FOREIGN KEY ("atribuicaoAtivaId") REFERENCES "AtribuicoesAnuncio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversas" ADD CONSTRAINT "Conversas_produtoAtivoId_fkey" FOREIGN KEY ("produtoAtivoId") REFERENCES "Produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AtribuicoesAnuncio" ADD CONSTRAINT "AtribuicoesAnuncio_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "Conversas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AtribuicoesAnuncio" ADD CONSTRAINT "AtribuicoesAnuncio_anuncioId_fkey" FOREIGN KEY ("anuncioId") REFERENCES "AnunciosMeta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensagens" ADD CONSTRAINT "Mensagens_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "Conversas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensagens" ADD CONSTRAINT "Mensagens_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "Turns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensagens" ADD CONSTRAINT "Mensagens_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "Templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Midias" ADD CONSTRAINT "Midias_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Midias" ADD CONSTRAINT "Midias_tipologiaId_fkey" FOREIGN KEY ("tipologiaId") REFERENCES "Tipologias"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Midias" ADD CONSTRAINT "Midias_mensagemId_fkey" FOREIGN KEY ("mensagemId") REFERENCES "Mensagens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turns" ADD CONSTRAINT "Turns_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "Conversas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turns" ADD CONSTRAINT "Turns_visitaId_fkey" FOREIGN KEY ("visitaId") REFERENCES "Visitas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolCalls" ADD CONSTRAINT "ToolCalls_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "Turns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Templates" ADD CONSTRAINT "Templates_waAccountId_fkey" FOREIGN KEY ("waAccountId") REFERENCES "WaAccounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventosMeta" ADD CONSTRAINT "EventosMeta_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "Conversas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventosMeta" ADD CONSTRAINT "EventosMeta_atribuicaoId_fkey" FOREIGN KEY ("atribuicaoId") REFERENCES "AtribuicoesAnuncio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacoes" ADD CONSTRAINT "Notificacoes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacoes" ADD CONSTRAINT "Notificacoes_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "Conversas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacoes" ADD CONSTRAINT "Notificacoes_visitaId_fkey" FOREIGN KEY ("visitaId") REFERENCES "Visitas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacoes" ADD CONSTRAINT "Notificacoes_vistaPor_fkey" FOREIGN KEY ("vistaPor") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Produtos" ADD CONSTRAINT "Produtos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tipologias" ADD CONSTRAINT "Tipologias_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoriasUnidade" ADD CONSTRAINT "CategoriasUnidade_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PoliticasProduto" ADD CONSTRAINT "PoliticasProduto_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerfisComprador" ADD CONSTRAINT "PerfisComprador_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotasProduto" ADD CONSTRAINT "NotasProduto_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotasProduto" ADD CONSTRAINT "NotasProduto_produtoId_tipologiaId_fkey" FOREIGN KEY ("produtoId", "tipologiaId") REFERENCES "Tipologias"("produtoId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "AnunciosMeta" ADD CONSTRAINT "AnunciosMeta_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnunciosMeta" ADD CONSTRAINT "AnunciosMeta_produtoId_perfilCompradorId_fkey" FOREIGN KEY ("produtoId", "perfilCompradorId") REFERENCES "PerfisComprador"("produtoId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "JanelasVisita" ADD CONSTRAINT "JanelasVisita_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloqueiosVisita" ADD CONSTRAINT "BloqueiosVisita_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visitas" ADD CONSTRAINT "Visitas_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visitas" ADD CONSTRAINT "Visitas_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visitas" ADD CONSTRAINT "Visitas_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "Conversas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visitas" ADD CONSTRAINT "Visitas_agendadaPor_fkey" FOREIGN KEY ("agendadaPor") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultadosVisita" ADD CONSTRAINT "ResultadosVisita_visitaId_fkey" FOREIGN KEY ("visitaId") REFERENCES "Visitas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultadosVisita" ADD CONSTRAINT "ResultadosVisita_relatadoPor_fkey" FOREIGN KEY ("relatadoPor") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DadosLead" ADD CONSTRAINT "DadosLead_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Qualificacoes" ADD CONSTRAINT "Qualificacoes_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Leads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Qualificacoes" ADD CONSTRAINT "Qualificacoes_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "Produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Qualificacoes" ADD CONSTRAINT "Qualificacoes_produtoId_perfilCompradorId_fkey" FOREIGN KEY ("produtoId", "perfilCompradorId") REFERENCES "PerfisComprador"("produtoId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Qualificacoes" ADD CONSTRAINT "Qualificacoes_qualificadoPor_fkey" FOREIGN KEY ("qualificadoPor") REFERENCES "Users"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- Eventos é o log de auditoria: só recebe inserções.
CREATE FUNCTION "eventos_somente_insercao"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Eventos só recebe inserções (% recusado)', TG_OP USING ERRCODE = 'restrict_violation';
END;
$$;
CREATE TRIGGER "Eventos_somente_insercao" BEFORE UPDATE OR DELETE ON "Eventos"
  FOR EACH ROW EXECUTE FUNCTION "eventos_somente_insercao"();
CREATE TRIGGER "Eventos_sem_truncate" BEFORE TRUNCATE ON "Eventos"
  FOR EACH STATEMENT EXECUTE FUNCTION "eventos_somente_insercao"();
