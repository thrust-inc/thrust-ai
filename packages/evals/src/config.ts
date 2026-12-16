// Configuração das evals, lida do .env da raiz.
import { conferirUrlEvals } from './banco.ts';

export function lerConfig(env: NodeJS.ProcessEnv) {
  const exigir = (nome: string) => {
    const v = env[nome];
    if (!v) throw new Error(`${nome} não definida (veja .env.example)`);
    return v;
  };
  // Banco local onde o agente roda, apagado a cada caso.
  const urlEvals = exigir('DATABASE_URL_EVALS');
  conferirUrlEvals(urlEvals);
  // Banco onde os resultados ficam: o local de desenvolvimento.
  const urlResultados = exigir('EVALS_RESULTADOS_URL');
  if (
    new URL(urlResultados).pathname === new URL(urlEvals).pathname &&
    new URL(urlResultados).host === new URL(urlEvals).host
  ) {
    throw new Error('EVALS_RESULTADOS_URL não pode ser o banco das evals, que é apagado a cada caso');
  }
  return {
    urlEvals,
    urlResultados,
    caResultados: env.EVALS_RESULTADOS_CA_CERT || undefined,
    openai: { apiKey: exigir('OPENAI_API_KEY'), modelo: exigir('OPENAI_MODEL') },
    modeloPortao: env.OPENAI_MODEL_PORTAO || 'gpt-6.1-terra',
    // O juiz é um modelo diferente do agente, e mais forte.
    modeloJuiz: exigir('EVALS_MODELO_JUIZ'),
  };
}
