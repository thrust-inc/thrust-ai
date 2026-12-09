// Worker: Graphile Worker com conexão direta (o LISTEN não funciona no pool em modo transaction).
import { hostname } from 'node:os';
import { run } from 'graphile-worker';
import { criarDb, criarPool, garantirNumero, relogioDoSistema } from '@thrust/domain';
import { criarLeitorDeMidiaOpenAI, criarModeloOpenAI, type ServicosDeEntrada } from '@thrust/agent';
import {
  criarCanalRoteado,
  criarCanalSimulador,
  criarCanalWhatsapp,
  criarCanalZapichat,
  listarTemplatesWhatsapp,
  listarTemplatesZapichat,
} from '@thrust/channel';
import { criarEmailDesligado, criarEmailResend, criarEmailSimulador } from '@thrust/email';
import { lerConfig } from './config.ts';
import { armazenamentoDesligado, criarArmazenamentoSpaces } from './spaces.ts';
import { criarTasks, CRONTAB } from './tasks/index.ts';

const config = lerConfig(process.env);
const pool = criarPool(config.url, config.poolMax, config.ca);
const db = criarDb(pool);

const modelo = criarModeloOpenAI(config.openai);

// O simulador sempre atende. O número real entra pela Cloud API da Meta ou, enquanto a Thrust não
// tem credenciais próprias, pelo Zapichat: a configuração aceita um dos dois, nunca os dois.
const { whatsapp, zapichat } = config;
const numero = whatsapp ?? zapichat;
if (numero) await garantirNumero(db, { wabaId: numero.wabaId, phoneNumberId: numero.phoneNumberId }, relogioDoSistema);
const canalReal = whatsapp
  ? criarCanalWhatsapp({ token: whatsapp.token })
  : zapichat
    ? criarCanalZapichat({ apiKey: zapichat.apiKey, channelId: zapichat.channelId, baseUrl: zapichat.baseUrl })
    : null;
const canal = criarCanalRoteado({ simulador: criarCanalSimulador(), whatsapp: canalReal });
console.log(
  whatsapp
    ? `canal real: número ${whatsapp.phoneNumberId}`
    : zapichat
      ? `canal real: número ${zapichat.phoneNumberId}, pelo Zapichat (canal ${zapichat.channelId})`
      : 'canal real desligado: só o simulador',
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
const templates = whatsapp
  ? {
      wabaId: whatsapp.wabaId,
      listar: () => listarTemplatesWhatsapp({ token: whatsapp.token, wabaId: whatsapp.wabaId }),
    }
  : zapichat
    ? {
        wabaId: zapichat.wabaId,
        listar: () =>
          listarTemplatesZapichat({
            apiKey: zapichat.apiKey,
            channelId: zapichat.channelId,
            baseUrl: zapichat.baseUrl,
          }),
      }
    : undefined;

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
    workerId,
  }),
  crontab: CRONTAB,
});

// Na subida, sem esperar o crontab. A chave evita job repetido quando vários workers sobem juntos.
if (templates) await runner.addJob('sincronizarTemplates', {}, { jobKey: 'sincronizarTemplates', maxAttempts: 1 });

// O Graphile trata SIGTERM e SIGINT: para de pegar jobs, sinaliza abortSignal e libera os dele.
await runner.promise.finally(() => db.fechar());
