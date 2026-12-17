import { lerConfigSpaces } from '@thrust/storage';

export function lerConfig(env: NodeJS.ProcessEnv) {
  const url = env.DATABASE_URL_DIRECT;
  if (!url) throw new Error('DATABASE_URL_DIRECT não definida');
  const concorrencia = Number(env.WORKER_CONCURRENCY ?? 5);
  // Sem a chave e o modelo, o worker não sobe: os turnos do agente falhariam todos em silêncio.
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY não definida');
  const modelo = env.OPENAI_MODEL;
  if (!modelo) throw new Error('OPENAI_MODEL não definida');
  const whatsapp = lerMeta(env);
  // A conta de anúncios é lida com o mesmo token do canal (A41). Sem ela, só a lista periódica não roda.
  const contaAnuncios = env.META_AD_ACCOUNT_ID || null;
  if (contaAnuncios && !whatsapp) throw new Error('META_AD_ACCOUNT_ID exige a configuração da Meta completa');
  // O conjunto de dados que recebe os eventos da conta do WhatsApp (A42). Sem ele, nenhum evento sai.
  // Fora de produção ele fica vazio: evento de conversa de teste não vai ao conjunto das campanhas.
  if (env.META_DATASET_ID && !whatsapp) throw new Error('META_DATASET_ID exige a configuração da Meta completa');
  // O evento offline leva o telefone do lead em hash (A44): só sai com a variável dele ligada.
  const offline = env.META_EVENTOS_OFFLINE === 'true';
  if (offline && !env.META_DATASET_ID) throw new Error('META_EVENTOS_OFFLINE exige META_DATASET_ID');
  const eventosMeta = env.META_DATASET_ID ? { datasetId: env.META_DATASET_ID, offline } : null;
  // Chave geral do agente (A51). Outro valor não sobe o worker: um "sim" ou "1" não pode deixar o
  // agente respondendo quando a intenção era pausar.
  const pausa = env.AGENTE_PAUSADO ?? '';
  if (!['', 'true', 'false'].includes(pausa)) throw new Error('AGENTE_PAUSADO tem de ser "true" ou "false"');
  return {
    agentePausado: pausa === 'true',
    whatsapp,
    contaAnuncios,
    eventosMeta,
    url,
    ca: env.DATABASE_CA_CERT,
    concorrencia,
    // Concorrência + LISTEN + uma folga para o crontab (A17).
    poolMax: Number(env.DB_POOL_MAX ?? concorrencia + 2),
    // Modelo em configuração (A15).
    // O da visão é um modelo de conversa que recebe imagem. O da transcrição é um modelo de
    // transcrição: os de conversa não recebem áudio.
    openai: {
      apiKey,
      modelo,
      // O que lê as respostas do portão de triagem (A46). Precisa responder bem antes do prazo de 8 s: o
      // gpt-6-luna acertava igual, mas passava do prazo em parte das chamadas.
      modeloPortao: env.OPENAI_MODEL_PORTAO || 'gpt-6.1-terra',
      modeloVisao: env.OPENAI_MODEL_VISAO || 'gpt-6-luna',
      modeloTranscricao: env.OPENAI_MODEL_TRANSCRICAO || 'gpt-transcribe',
    },
    // Storage de mídia: sem a chave e o segredo, a leitura de áudio e imagem fica desligada.
    spaces: lerConfigSpaces(env),
    ...lerEmail(env),
  };
}

const PAINEL_LOCAL = 'http://localhost:3000';

/**
 * E-mail dos convites. Sem a chave do Resend, o e-mail fica desligado: o envio é recusado e o
 * convite registra a falha. Com a chave, o remetente e o endereço do painel são obrigatórios, e o
 * endereço tem de ser https: o link do convite sai dele, nunca do que uma requisição informa.
 */
function lerEmail(env: NodeJS.ProcessEnv) {
  if (!env.RESEND_API_KEY) {
    return { email: null, urlPainel: (env.PAINEL_URL || PAINEL_LOCAL).replace(/\/+$/, '') };
  }
  if (!env.EMAIL_REMETENTE) throw new Error('configuração do e-mail incompleta: falta EMAIL_REMETENTE');
  if (!env.PAINEL_URL) throw new Error('configuração do e-mail incompleta: falta PAINEL_URL');
  let url: URL;
  try {
    url = new URL(env.PAINEL_URL);
  } catch {
    throw new Error('PAINEL_URL não é um endereço válido');
  }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PAINEL_URL tem de ser o endereço https do painel, sem caminho');
  }
  return {
    email: { apiKey: env.RESEND_API_KEY, remetente: env.EMAIL_REMETENTE },
    urlPainel: url.origin,
  };
}

/**
 * Canal real: o token de acesso, o phone number ID do agente e o ID da WABA. Sem os três, o worker
 * atende só o simulador. Com só alguns, não sobe: um canal pela metade perderia mensagem em silêncio.
 */
function lerMeta(env: NodeJS.ProcessEnv) {
  const variaveis = {
    META_ACCESS_TOKEN: env.META_ACCESS_TOKEN,
    META_PHONE_NUMBER_ID: env.META_PHONE_NUMBER_ID,
    META_WABA_ID: env.META_WABA_ID,
  };
  const faltam = Object.entries(variaveis)
    .filter(([, valor]) => !valor)
    .map(([nome]) => nome);
  if (faltam.length === Object.keys(variaveis).length) return null;
  if (faltam.length > 0) throw new Error(`configuração da Meta incompleta: falta ${faltam.join(', ')}`);
  return {
    token: variaveis.META_ACCESS_TOKEN!,
    phoneNumberId: variaveis.META_PHONE_NUMBER_ID!,
    wabaId: variaveis.META_WABA_ID!,
  };
}
