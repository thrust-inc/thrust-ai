export function lerConfig(env: NodeJS.ProcessEnv) {
  const url = env.DATABASE_URL_DIRECT;
  if (!url) throw new Error('DATABASE_URL_DIRECT não definida');
  const concorrencia = Number(env.WORKER_CONCURRENCY ?? 5);
  // Sem a chave e o modelo, o worker não sobe: os turnos do agente falhariam todos em silêncio.
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY não definida');
  const modelo = env.OPENAI_MODEL;
  if (!modelo) throw new Error('OPENAI_MODEL não definida');
  return {
    ...lerCanalReal(env),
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
      modeloVisao: env.OPENAI_MODEL_VISAO || 'gpt-6-luna',
      modeloTranscricao: env.OPENAI_MODEL_TRANSCRICAO || 'gpt-transcribe',
    },
    spaces: lerSpaces(env),
    ...lerEmail(env),
  };
}

const PAINEL_LOCAL = 'http://localhost:3000';

/**
 * E-mail dos convites. Sem a chave do Resend, o e-mail fica desligado: o envio é recusado e o
 * convite registra a falha. O simulador, que mostra o link do convite no registro, só liga com
 * EMAIL_SIMULADO=true e nunca em produção, porque o link é uma credencial. Com a chave, o
 * remetente e o endereço do painel são obrigatórios, e o endereço tem de ser https: o link do
 * convite sai dele, nunca do que uma requisição informa.
 */
function lerEmail(env: NodeJS.ProcessEnv) {
  const emailSimulado = env.EMAIL_SIMULADO === 'true';
  if (emailSimulado && env.NODE_ENV === 'production') throw new Error('EMAIL_SIMULADO não vale em produção');
  if (emailSimulado && env.RESEND_API_KEY) throw new Error('EMAIL_SIMULADO e RESEND_API_KEY não valem juntas');
  if (!env.RESEND_API_KEY) {
    return { email: null, emailSimulado, urlPainel: (env.PAINEL_URL || PAINEL_LOCAL).replace(/\/+$/, '') };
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
    emailSimulado: false,
    urlPainel: url.origin,
  };
}

/**
 * O número real tem um canal só: a Cloud API da Meta ou, enquanto a Thrust não tem credenciais
 * próprias, o Zapichat. Qualquer variável ZAPICHAT_* escolhe o Zapichat.
 */
function lerCanalReal(env: NodeJS.ProcessEnv) {
  const zapichat = lerZapichat(env);
  return zapichat ? { whatsapp: null, zapichat } : { whatsapp: lerMeta(env), zapichat: null };
}

/**
 * Canal provisório: a chave de API, o canal e o endereço do Zapichat, mais os ids do número, que
 * são os mesmos da Cloud API. O token da Meta fica com o Zapichat, então ele não vale junto.
 * Com só parte das variáveis, o worker não sobe.
 */
function lerZapichat(env: NodeJS.ProcessEnv) {
  const proprias = {
    ZAPICHAT_API_KEY: env.ZAPICHAT_API_KEY,
    ZAPICHAT_CHANNEL_ID: env.ZAPICHAT_CHANNEL_ID,
    ZAPICHAT_BASE_URL: env.ZAPICHAT_BASE_URL,
  };
  if (Object.values(proprias).every((valor) => !valor)) return null;
  if (env.META_ACCESS_TOKEN) {
    throw new Error('META_ACCESS_TOKEN e ZAPICHAT_* não valem juntas: o número real tem um canal só');
  }
  const variaveis = { ...proprias, META_PHONE_NUMBER_ID: env.META_PHONE_NUMBER_ID, META_WABA_ID: env.META_WABA_ID };
  const faltam = Object.entries(variaveis)
    .filter(([, valor]) => !valor)
    .map(([nome]) => nome);
  if (faltam.length > 0) throw new Error(`configuração do Zapichat incompleta: falta ${faltam.join(', ')}`);
  let url: URL | null = null;
  try {
    url = new URL(variaveis.ZAPICHAT_BASE_URL!);
  } catch {
    // cai no erro abaixo
  }
  if (url?.protocol !== 'https:') throw new Error('ZAPICHAT_BASE_URL tem de ser um endereço https');
  return {
    apiKey: variaveis.ZAPICHAT_API_KEY!,
    channelId: variaveis.ZAPICHAT_CHANNEL_ID!,
    baseUrl: variaveis.ZAPICHAT_BASE_URL!,
    phoneNumberId: variaveis.META_PHONE_NUMBER_ID!,
    wabaId: variaveis.META_WABA_ID!,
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

/**
 * Storage de mídia. Sem a chave e o segredo, a leitura de áudio e imagem fica desligada. Com um dos
 * dois, o conjunto precisa estar completo: o endpoint e o bucket já vêm no spec do app.
 */
function lerSpaces(env: NodeJS.ProcessEnv) {
  if (!env.SPACES_KEY && !env.SPACES_SECRET) return null;
  const variaveis = {
    SPACES_ENDPOINT: env.SPACES_ENDPOINT,
    SPACES_BUCKET: env.SPACES_BUCKET,
    SPACES_KEY: env.SPACES_KEY,
    SPACES_SECRET: env.SPACES_SECRET,
  };
  const faltam = Object.entries(variaveis)
    .filter(([, valor]) => !valor)
    .map(([nome]) => nome);
  if (faltam.length > 0) throw new Error(`configuração do Spaces incompleta: falta ${faltam.join(', ')}`);
  return {
    endpoint: variaveis.SPACES_ENDPOINT!,
    bucket: variaveis.SPACES_BUCKET!,
    chave: variaveis.SPACES_KEY!,
    segredo: variaveis.SPACES_SECRET!,
  };
}
