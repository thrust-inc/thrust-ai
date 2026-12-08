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
    whatsapp: lerMeta(env),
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
