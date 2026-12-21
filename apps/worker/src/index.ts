// Worker: Graphile Worker com conexão direta (o LISTEN não funciona no pool em modo transaction).
import { hostname } from 'node:os';
import { run } from 'graphile-worker';
import {
  conferirModelosDosProdutos,
  criarDb,
  criarPool,
  garantirNumero,
  lerModelosDeAtendimento,
  lerSchemaFila,
  pastaDosModelos,
  relogioDoSistema,
} from '@thrust/domain';
import {
  criarLeitorDeMidiaOpenAI,
  criarModeloOpenAI,
  criarVerificadorOpenAI,
  type ServicosDeEntrada,
} from '@thrust/agent';
import {
  buscarAnuncioMeta,
  criarCanalRoteado,
  criarCanalSimulador,
  criarCanalWhatsapp,
  criarEnvioEventosMeta,
  listarAnunciosMeta,
  listarTemplatesWhatsapp,
} from '@thrust/channel';
import { criarEmailDesligado, criarEmailResend } from '@thrust/email';
import { armazenamentoDesligado, criarArmazenamentoSpaces } from '@thrust/storage';
import { lerConfig } from './config.ts';
import { criarTasks, CRONTAB } from './tasks/index.ts';

const config = lerConfig(process.env);
const pool = criarPool(config.url, config.poolMax, config.ca);
const db = criarDb(pool);

const modelo = criarModeloOpenAI(config.openai);

// Modelos de atendimento: lidos uma vez, na subida. Definição inválida, ou produto ativo que aponta
// para um modelo que não existe, impede o worker de subir.
const modelos = lerModelosDeAtendimento(pastaDosModelos());
await conferirModelosDosProdutos(db.cliente(), modelos);
console.log(
  modelos.size
    ? `modelos de atendimento: ${[...modelos.values()].map((m) => m.versao).join(', ')}`
    : 'modelos de atendimento: nenhum',
);
const verificador = criarVerificadorOpenAI({ apiKey: config.openai.apiKey, modelo: config.openai.modeloPortao });

// O simulador sempre atende. O número real entra quando a configuração da Meta está completa.
if (config.whatsapp) {
  const { wabaId, phoneNumberId } = config.whatsapp;
  // O conjunto de dados fica na conta do WhatsApp: é por ele que o envio dos eventos decide se sai.
  const datasetId = config.eventosMeta?.datasetId ?? null;
  await garantirNumero(db, { wabaId, phoneNumberId, datasetId }, relogioDoSistema);
}
const canal = criarCanalRoteado({
  simulador: criarCanalSimulador(),
  whatsapp: config.whatsapp ? criarCanalWhatsapp({ token: config.whatsapp.token }) : null,
});
console.log(
  config.whatsapp ? `canal real: número ${config.whatsapp.phoneNumberId}` : 'canal real desligado: só o simulador',
);
const spaces = config.spaces ? criarArmazenamentoSpaces(config.spaces) : null;
/** A Meta baixa a mídia do produto logo depois do envio: 10 minutos sobram. */
const VALIDADE_URL_MIDIA_S = 600;
const urlDaMidia = spaces ? (chave: string) => spaces.urlAssinada(chave, VALIDADE_URL_MIDIA_S) : undefined;

// Entrada do turno: mídia do lead para o Spaces, transcrição, visão e Moderation.
const entrada: ServicosDeEntrada = {
  baixarMidia: (alvo) => canal.baixarMidia(alvo),
  armazenamento: spaces ?? armazenamentoDesligado,
  ...criarLeitorDeMidiaOpenAI(config.openai),
};
console.log(config.spaces ? `mídia: bucket ${config.spaces.bucket}` : 'mídia desligada: Spaces não configurado');

// Convites do painel: Resend quando configurado. Sem ele, o envio é recusado e o convite fica
// com a falha.
const email = config.email ? criarEmailResend(config.email) : criarEmailDesligado();
console.log(
  config.email ? `e-mail: Resend, links para ${config.urlPainel}` : 'e-mail desligado: Resend não configurado',
);

// A tabela Templates acompanha o que está aprovado na Meta para a conta.
const { whatsapp } = config;
const templates = whatsapp
  ? {
      wabaId: whatsapp.wabaId,
      listar: () => listarTemplatesWhatsapp({ token: whatsapp.token, wabaId: whatsapp.wabaId }),
    }
  : undefined;

// AnunciosMeta acompanha a conta de anúncios (A41). O anúncio que chega no referral é buscado pelo
// id, e a lista da conta roda no crontab quando a conta está configurada.
const { contaAnuncios } = config;
const anuncios = whatsapp
  ? {
      buscar: (sourceId: string) => buscarAnuncioMeta({ token: whatsapp.token, anuncioId: sourceId }),
      ...(contaAnuncios ? { listar: () => listarAnunciosMeta({ token: whatsapp.token, contaId: contaAnuncios }) } : {}),
    }
  : undefined;
console.log(
  contaAnuncios ? 'anúncios: conta configurada, lista sincronizada' : 'anúncios: sem conta, só a busca por anúncio',
);

// Eventos à Conversions API (A42): só com o canal real e o conjunto de dados configurado.
const eventosMeta = whatsapp && config.eventosMeta ? criarEnvioEventosMeta({ token: whatsapp.token }) : undefined;
console.log(
  config.eventosMeta
    ? `eventos da Meta: enviados${config.eventosMeta.offline ? ', com os offline' : ', sem os offline'}`
    : 'eventos da Meta: desligados, sem conjunto de dados',
);
console.log(
  config.agentePausado
    ? 'agente PAUSADO (AGENTE_PAUSADO=true): as conversas passam para a equipe'
    : 'agente: respondendo',
);

const workerId = `${hostname()}:${process.pid}:${crypto.randomUUID().slice(0, 8)}`;

const runner = await run({
  pgPool: pool,
  // graphile_worker, ou public no preview (GRAPHILE_WORKER_SCHEMA).
  schema: lerSchemaFila(),
  concurrency: config.concorrencia,
  taskList: criarTasks({
    db,
    relogio: relogioDoSistema,
    canal,
    modelo,
    modelos,
    verificador,
    entrada,
    urlDaMidia,
    email,
    urlPainel: config.urlPainel,
    templates,
    anuncios,
    eventosMeta,
    eventosOffline: config.eventosMeta?.offline ?? false,
    agentePausado: config.agentePausado,
    workerId,
  }),
  crontab: CRONTAB,
});

// Na subida, sem esperar o crontab. A chave evita job repetido quando vários workers sobem juntos.
if (templates) await runner.addJob('sincronizarTemplates', {}, { jobKey: 'sincronizarTemplates', maxAttempts: 1 });
if (anuncios?.listar) await runner.addJob('sincronizarAnuncios', {}, { jobKey: 'sincronizarAnuncios', maxAttempts: 1 });

// O Graphile trata SIGTERM e SIGINT: para de pegar jobs, sinaliza abortSignal e libera os dele.
await runner.promise.finally(() => db.fechar());
