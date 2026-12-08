// Templates dos envios de visita. Fonte dos textos: docs/textos-fixos.md. Saem fora da janela de
// 24 h e, dentro dela, quando a conversa está com_humano. O texto e o nome são os aprovados na
// Meta: mudar qualquer um aqui pede nova aprovação.
export type EnvioVisita = 'confirmacao' | 'lembrete' | 'verificacao1' | 'verificacao2';

export const IDIOMA_TEMPLATES = 'pt_BR';
export const CATEGORIA_TEMPLATES = 'UTILITY';

export type DefinicaoTemplate = {
  nome: string;
  /** Valor de Templates.finalidade. */
  finalidade: string;
  corpo: string;
  variaveis: readonly string[];
  /** Respostas rápidas. O pipeline lê o botão como texto (A9, B8). */
  botoes: readonly string[];
};

export const TEMPLATES_VISITA: Record<EnvioVisita, DefinicaoTemplate> = {
  confirmacao: {
    nome: 'visita_confirmacao',
    finalidade: 'confirmacao',
    corpo:
      'Olá, {{nome}}! Passando para confirmar sua visita ao {{produto}} amanhã, {{data}}, às {{hora}}.\n\nO endereço é {{endereco}}. Você confirma?',
    variaveis: ['nome', 'produto', 'data', 'hora', 'endereco'],
    botoes: ['Confirmo', 'Preciso remarcar'],
  },
  lembrete: {
    nome: 'visita_lembrete',
    finalidade: 'lembrete',
    corpo:
      'Oi, {{nome}}! Sua visita ao {{produto}} é hoje, às {{hora}}.\n\nO endereço é {{endereco}}, e quem vai te receber é o {{atendente}}. Se surgir algum imprevisto, é só responder esta mensagem.',
    variaveis: ['nome', 'produto', 'hora', 'endereco', 'atendente'],
    botoes: [],
  },
  verificacao1: {
    nome: 'visita_verificacao_1',
    finalidade: 'verificacao_1',
    corpo:
      'Oi, {{nome}}! E aí, como foi a visita ao {{produto}}?\n\nConta para a gente o que achou. Se não deu para ir, também é só avisar que marcamos outro horário.',
    variaveis: ['nome', 'produto'],
    botoes: [],
  },
  verificacao2: {
    nome: 'visita_verificacao_2',
    finalidade: 'verificacao_2',
    corpo:
      'Olá, {{nome}}! Ontem era o dia da sua visita ao {{produto}}.\n\nConseguiu ir? Queremos saber o que achou. Se não deu, podemos marcar outro horário.',
    variaveis: ['nome', 'produto'],
    botoes: [],
  },
};

/** O texto que o lead recebe, para o CHAT mostrar a mensagem como ela saiu. */
export function renderizarTemplate(t: DefinicaoTemplate, parametros: Record<string, string>): string {
  return t.corpo.replace(/\{\{(\w+)\}\}/g, (_, nome: string) => parametros[nome] ?? '');
}
