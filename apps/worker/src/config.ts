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
  // Com o código de teste, os eventos saem como eventos de teste e não contam para as campanhas.
  if (env.META_DATASET_ID && !whatsapp) throw new Error('META_DATASET_ID exige a configuração da Meta completa');
  // O evento offline leva o telefone do lead em hash (A44): só sai com a variável dele ligada.
  const offline = env.META_EVENTOS_OFFLINE === 'true';
  if (offline && !env.META_DATASET_ID) throw new Error('META_EVENTOS_OFFLINE exige META_DATASET_ID');
  const eventosMeta = env.META_DATASET_ID
    ? { datasetId: env.META_DATASET_ID, testEventCode: env.META_TEST_EVENT_CODE || null, offline }
    : null;
  return {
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
