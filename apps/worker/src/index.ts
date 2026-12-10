// Worker: Graphile Worker com conexão direta (o LISTEN não funciona no pool em modo transaction).
import { hostname } from 'node:os';
import { run } from 'graphile-worker';
import { criarDb, criarPool, garantirNumero, relogioDoSistema } from '@thrust/domain';
import { criarLeitorDeMidiaOpenAI, criarModeloOpenAI, type ServicosDeEntrada } from '@thrust/agent';
import {
  buscarAnuncioMeta,
  criarCanalRoteado,
  criarCanalSimulador,
  criarCanalWhatsapp,
  criarEnvioEventosMeta,
  listarAnunciosMeta,
  listarTemplatesWhatsapp,
} from '@thrust/channel';
import { criarEmailDesligado, criarEmailResend, criarEmailSimulador } from '@thrust/email';
import { lerConfig } from './config.ts';
import { armazenamentoDesligado, criarArmazenamentoSpaces } from './spaces.ts';
import { criarTasks, CRONTAB } from './tasks/index.ts';

const config = lerConfig(process.env);
const pool = criarPool(config.url, config.poolMax, config.ca);
const db = criarDb(pool);

const modelo = criarModeloOpenAI(config.openai);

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
// com a falha. O simulador, que mostra o link no registro, só liga com EMAIL_SIMULADO=true.
const email = config.email
  ? criarEmailResend(config.email)
  : config.emailSimulado
    ? criarEmailSimulador({ registrar: (linha) => console.log(linha) })
    : criarEmailDesligado();
console.log(
  config.email
    ? `e-mail: Resend, links para ${config.urlPainel}`
    : config.emailSimulado
      ? `e-mail simulado: o link do convite sai aqui no registro, para ${config.urlPainel}`
      : 'e-mail desligado: Resend não configurado',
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
const eventosMeta =
  whatsapp && config.eventosMeta
    ? criarEnvioEventosMeta({ token: whatsapp.token, testEventCode: config.eventosMeta.testEventCode })
    : undefined;
console.log(
  config.eventosMeta
    ? `eventos da Meta: enviados${config.eventosMeta.testEventCode ? ', como eventos de teste' : ''}${config.eventosMeta.offline ? ', com os offline' : ', sem os offline'}`
    : 'eventos da Meta: desligados, sem conjunto de dados',
);

const workerId = `${hostname()}:${process.pid}:${crypto.randomUUID().slice(0, 8)}`;

const runner = await run({
  pgPool: pool,
  concurrency: config.concorrencia,
  taskList: criarTasks({
    db,
    relogio: relogioDoSistema,
    canal,
    modelo,
    entrada,
    urlDaMidia,
    email,
    urlPainel: config.urlPainel,
    templates,
    anuncios,
    eventosMeta,
    eventosOffline: config.eventosMeta?.offline ?? false,
    workerId,
  }),
  crontab: CRONTAB,
});

// Na subida, sem esperar o crontab. A chave evita job repetido quando vários workers sobem juntos.
if (templates) await runner.addJob('sincronizarTemplates', {}, { jobKey: 'sincronizarTemplates', maxAttempts: 1 });
if (anuncios?.listar) await runner.addJob('sincronizarAnuncios', {}, { jobKey: 'sincronizarAnuncios', maxAttempts: 1 });

// O Graphile trata SIGTERM e SIGINT: para de pegar jobs, sinaliza abortSignal e libera os dele.
await runner.promise.finally(() => db.fechar());
