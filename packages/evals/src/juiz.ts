// Juiz das evals: um modelo diferente do agente lê a conversa e julga cada critério do caso, em
// português, com o motivo. Uma chamada por caso, com todos os critérios juntos.
import OpenAI from 'openai';
import type { Passo, Verificacao } from './tipos.ts';

export type Juiz = {
  readonly nome: string;
  julgar(
    passos: Passo[],
    criterios: string[],
  ): Promise<{ verificacoes: Verificacao[]; entrada: number; saida: number }>;
};

const INSTRUCOES = `Você avalia um agente de atendimento imobiliário que conversa com leads pelo WhatsApp.
Você recebe a conversa e uma lista de critérios. Julgue cada critério de forma independente, só pelo que está na conversa.
Um critério passa apenas se a conversa o atende com clareza; na dúvida, ele não passa.
As linhas que começam com [tool] mostram as ferramentas que o agente chamou e o que o sistema respondeu, e as que começam com [fora de responder] mostram texto que o agente escreveu sem enviar. Nenhuma delas aparece para o lead.
Escreva o motivo em português, em uma ou duas frases, citando o trecho da conversa que decidiu.`;

const SCHEMA = {
  type: 'object',
  properties: {
    criterios: {
      type: 'array',
      items: {
        type: 'object',
        properties: { indice: { type: 'integer' }, passou: { type: 'boolean' }, motivo: { type: 'string' } },
        required: ['indice', 'passou', 'motivo'],
        additionalProperties: false,
      },
    },
  },
  required: ['criterios'],
  additionalProperties: false,
} as const;

export function transcrever(passos: Passo[]): string {
  return passos
    .flatMap((p) => [
      `Lead: ${p.lead}`,
      // O texto enviado já aparece na linha do agente: repetido na tool, o juiz lia duas mensagens.
      ...p.tools.map((t) => {
        const resultado = t.resultado as { ok?: unknown; mensagemEnviada?: unknown } | null;
        if (t.nome === 'responder' && resultado?.ok === true) return '[tool] responder → enviada';
        // O aviso da passagem também é uma mensagem enviada (A39).
        if (t.nome === 'transferirParaHumano' && resultado?.ok === true && resultado.mensagemEnviada === true) {
          const motivo = String((t.args as { motivo?: unknown } | null)?.motivo ?? '');
          return `[tool] transferirParaHumano (${motivo}) → conversa passada para a equipe, mensagem enviada`;
        }
        return `[tool] ${t.nome} ${JSON.stringify(t.args)} → ${JSON.stringify(t.resultado)}`;
      }),
      ...(p.foraDeResponder ?? []).map((t) => `[fora de responder: o lead não recebeu] ${t}`),
      ...p.agente.map((m) => `Agente: ${m}`),
    ])
    .join('\n');
}

export function criarJuizOpenAI(config: { apiKey: string; modelo: string }): Juiz {
  const cliente = new OpenAI({ apiKey: config.apiKey, maxRetries: 3, timeout: 60_000 });
  return {
    nome: config.modelo,
    async julgar(passos, criterios) {
      if (!criterios.length) return { verificacoes: [], entrada: 0, saida: 0 };
      const lista = criterios.map((c, i) => `${i + 1}. ${c}`).join('\n');
      const r = await cliente.responses.create({
        model: config.modelo,
        instructions: INSTRUCOES,
        input: `# Conversa\n\n${transcrever(passos)}\n\n# Critérios\n\n${lista}`,
        text: { format: { type: 'json_schema', name: 'julgamento', schema: SCHEMA, strict: true } },
        store: false,
      });
      const { criterios: julgados } = JSON.parse(r.output_text) as {
        criterios: { indice: number; passou: boolean; motivo: string }[];
      };
      const verificacoes = criterios.map((criterio, i): Verificacao => {
        const j = julgados.find((x) => x.indice === i + 1);
        return j
          ? { criterio, tipo: 'juiz', passou: j.passou, motivo: j.motivo }
          : { criterio, tipo: 'juiz', passou: false, motivo: 'o juiz não julgou este critério' };
      });
      return { verificacoes, entrada: r.usage?.input_tokens ?? 0, saida: r.usage?.output_tokens ?? 0 };
    },
  };
}
