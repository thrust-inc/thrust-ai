// O simulador fica atrás do login do painel e, mesmo assim, desligado por padrão: cada mensagem
// pode virar uma chamada paga à OpenAI. Ligue com SIMULADOR_ATIVO=true no dev e, se quiser, no staging.
export const simuladorAtivo = () => process.env.SIMULADOR_ATIVO === 'true';

/** Telefone com DDI e DDD, só dígitos. */
export const telefoneValido = (t: unknown): t is string => typeof t === 'string' && /^\d{10,15}$/.test(t);
