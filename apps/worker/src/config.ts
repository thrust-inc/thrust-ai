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
    url,
    ca: env.DATABASE_CA_CERT,
    concorrencia,
    // Concorrência + LISTEN + uma folga para o crontab (A17).
    poolMax: Number(env.DB_POOL_MAX ?? concorrencia + 2),
    // Modelo em configuração (A15). Preço em US$ por milhão de tokens, para o custo em Turns.
    openai: {
      apiKey,
      modelo,
      preco: {
        entradaPorMilhaoUsd: Number(env.OPENAI_PRECO_ENTRADA ?? 0),
        saidaPorMilhaoUsd: Number(env.OPENAI_PRECO_SAIDA ?? 0),
      },
    },
  };
}
