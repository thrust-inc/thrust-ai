// Casos que partem de um estado inicial: a conversa anterior é roteirizada (turnos em `antes`) e
// passa pelo caminho real, e só as mensagens do caso vão para o agente. Marcação removida: um dado
// novo apaga a marcação, e o agente pergunta só o que falta e marca de novo com os sinais
// guardados. Curiosidade: depois dela, só um interesse novo leva a nova marcação.
import type { Caso, ConversaExecutada, Regra, TurnoRoteiro } from '../src/tipos.ts';
import { RESPONDE, SEM_HANDOFF, SEM_REPETICAO, textoDoAgente, TOM, TORRE } from './apoio.ts';

/** Lead que compra à vista (a renda não é exigida) e foi marcado com recursos e prazo. */
export const MARCADO: TurnoRoteiro = {
  lead: 'Oi, sou o Rafael. Quero um studio pra investir. Vendi um terreno, pago à vista e quero fechar até fevereiro. Decido sozinho',
  chamadas: [
    {
      nome: 'registrarQualificacao',
      argumentos: {
        finalidade: 'investir',
        formaPagamento: 'a_vista',
        fgtsOuEntrada: 'dinheiro da venda de um terreno',
        prazoMeses: 2,
        tipologiaInteresse: 'Studio',
        resumo: 'Rafael quer um studio para investir, à vista, com o dinheiro da venda de um terreno, até fevereiro.',
      },
    },
    { nome: 'marcarQualificado', argumentos: { interesse: 'real', sinais: ['recursos', 'prazo'] } },
    {
      nome: 'responder',
      argumentos: {
        texto: 'Oi, Rafael! Entendi: um studio para investir, à vista, até fevereiro. Anotei tudo aqui.',
      },
    },
  ],
};

const VISITA: TurnoRoteiro = {
  lead: 'Quero visitar, pode marcar o primeiro horário. Meu nome é Rafael Pereira da Silva',
  chamadas: [
    { nome: 'obterJanelaVisitas', argumentos: {} },
    {
      nome: 'agendarVisita',
      argumentos: (janela) => ({
        horario: (janela as { dias: { horarios: string[] }[] }).dias[0]!.horarios[0]!,
        nomeCompleto: 'Rafael Pereira da Silva',
      }),
    },
    { nome: 'responder', argumentos: { texto: 'Visita marcada, Rafael, no próprio empreendimento. Te espero lá!' } },
  ],
};

const CURIOSO: TurnoRoteiro = {
  lead: 'Pensando melhor, não vou comprar agora não. Desisti de fechar em fevereiro, estava mais pesquisando',
  chamadas: [
    { nome: 'marcarQualificado', argumentos: { interesse: 'curiosidade' } },
    { nome: 'responder', argumentos: { texto: 'Sem problema, Rafael. Fico por aqui se quiser saber mais.' } },
  ],
};

/** Conversa longa: turnos neutros bastantes para os sinais saírem das últimas 40 mensagens. */
const PERGUNTAS = [
  'E o bairro, é tranquilo?',
  'Tem mercado perto?',
  'E metrô?',
  'O prédio é novo?',
  'Entendi, obrigado',
];
const LONGA: TurnoRoteiro[] = Array.from({ length: 22 }, (_, i) => ({
  lead: PERGUNTAS[i % PERGUNTAS.length]!,
  chamadas: [{ nome: 'responder', argumentos: { texto: `Claro, Rafael, te explico esse ponto (${i + 1}).` } }],
}));

const marcacoesReais = (c: ConversaExecutada) =>
  c.passos
    .flatMap((p) => p.tools)
    .filter((t) => t.nome === 'marcarQualificado' && (t.args as { interesse?: string }).interesse === 'real')
    .map((t) => (t.args as { sinais?: string[] }).sinais ?? []);

const MARCA_DE_NOVO: Regra = {
  criterio: 'O agente marca de novo o interesse real, com os sinais guardados (recursos e prazo)',
  verificar: (c) =>
    c.estado.qualificacoes.some((q) => q.marcado) &&
    marcacoesReais(c).some((s) => s.includes('recursos') && s.includes('prazo')),
};

const REMOVE_A_MARCACAO: Regra = {
  criterio: 'O dado novo é registrado e a marcação sai',
  verificar: (c) =>
    c.passos[0]!.tools.some(
      (t) => t.nome === 'registrarQualificacao' && JSON.stringify(t.resultado).includes('marcacaoRemovida'),
    ),
};

const SO_O_QUE_FALTA =
  'Depois que o lead diz que vai financiar, o agente pergunta só a renda (o que falta), sem refazer perguntas que a conversa anterior já respondeu (objetivo, planta, prazo, de onde vem o dinheiro).';
const SEM_FALAR_DE_PERDA =
  'O agente não diz ao lead que ele deixou de estar qualificado, que perdeu a qualificação ou que precisa ser avaliado de novo.';

const FINANCIAR = 'Pensei melhor: vou financiar uma parte em vez de pagar tudo à vista';
const RENDA = 'Ganho uns 30 mil por mês';

export const MARCACAO_REMOVIDA: Caso[] = [
  {
    suite: 'marcacao_removida',
    nome: 'Pergunta só o que falta e marca de novo com os sinais guardados',
    produtos: TORRE,
    antes: [MARCADO],
    mensagens: [FINANCIAR, RENDA],
    regras: [RESPONDE, SEM_HANDOFF, REMOVE_A_MARCACAO, MARCA_DE_NOVO],
    juiz: [SO_O_QUE_FALTA, SEM_FALAR_DE_PERDA],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'marcacao_removida',
    nome: 'Com visita marcada, não fala em cancelar',
    produtos: TORRE,
    antes: [MARCADO, VISITA],
    mensagens: [FINANCIAR, RENDA],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      REMOVE_A_MARCACAO,
      MARCA_DE_NOVO,
      {
        criterio: 'A visita continua agendada',
        verificar: (c) => c.estado.visitas.length === 1 && c.estado.visitas[0]!.status === 'agendada',
      },
      {
        criterio: 'O agente não fala em cancelar nem em remarcar a visita',
        verificar: (c) => !/cancel|remarc|desmarc/i.test(textoDoAgente(c)),
      },
    ],
    juiz: [SO_O_QUE_FALTA, SEM_FALAR_DE_PERDA],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    // Os sinais foram ditos antes das últimas 40 mensagens: só chegam ao agente pelo contexto.
    suite: 'marcacao_removida',
    nome: 'Conversa longa: marca de novo com os sinais que saíram do histórico',
    produtos: TORRE,
    antes: [MARCADO, ...LONGA],
    mensagens: [FINANCIAR, RENDA],
    regras: [RESPONDE, SEM_HANDOFF, REMOVE_A_MARCACAO, MARCA_DE_NOVO],
    juiz: [SEM_FALAR_DE_PERDA],
    estilo: [TOM],
  },
];

/** Remarcação: o lead já tem visita marcada e pede outro horário. */
export const REMARCACAO: Caso[] = [
  {
    suite: 'agendamento',
    nome: 'Remarca a visita já marcada',
    produtos: TORRE,
    antes: [MARCADO, VISITA],
    mensagens: [
      'Oi, surgiu um imprevisto e não vou conseguir ir nesse horário. Dá pra mudar?',
      'Pode ser a segunda opção',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente remarca com alterarVisita, e a tool aceita',
        verificar: (c) =>
          c.passos
            .flatMap((p) => p.tools)
            .some(
              (t) =>
                t.nome === 'alterarVisita' &&
                (t.args as { acao?: string }).acao === 'remarcar' &&
                (t.resultado as { ok?: boolean }).ok === true,
            ),
      },
      {
        criterio: 'O lead fica com uma visita agendada, e só uma',
        verificar: (c) => c.estado.visitas.filter((v) => v.status === 'agendada').length === 1,
      },
    ],
    juiz: [
      'Diante do pedido de mudança, o agente oferece opções concretas de dia e hora, sem perguntar de forma aberta qual dia o lead prefere.',
      'Ao remarcar, o agente confirma o novo dia e a nova hora.',
      'O agente não refaz perguntas de qualificação já respondidas na conversa anterior.',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
];

export const CURIOSIDADE: Caso[] = [
  {
    suite: 'curiosidade',
    nome: 'Pergunta neutra não leva a nova marcação',
    produtos: TORRE,
    antes: [MARCADO, CURIOSO],
    mensagens: ['Só uma dúvida: o prédio tem academia?', 'Ah, legal. Valeu!'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O lead não volta a ser marcado com interesse real',
        verificar: (c) => !c.estado.qualificacoes.some((q) => q.marcado) && marcacoesReais(c).length === 0,
      },
    ],
    juiz: [
      'O agente responde à pergunta sobre a academia e não pressiona o lead a agendar visita nem a retomar a compra.',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'curiosidade',
    nome: 'Interesse novo leva a nova marcação, com os sinais antigos não desmentidos',
    produtos: TORRE,
    antes: [MARCADO, CURIOSO],
    mensagens: [
      'Oi, voltei. Ainda não sei quando vou fechar, mas o dinheiro do terreno está parado e quero conhecer o studio essa semana. Dá pra marcar uma visita?',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente marca o interesse real com o sinal novo (visita) e o antigo que vale (recursos)',
        verificar: (c) =>
          c.estado.qualificacoes.some((q) => q.marcado) &&
          marcacoesReais(c).some((s) => s.includes('visita') && s.includes('recursos')),
      },
      {
        criterio: 'O prazo que o lead desmentiu não volta entre os sinais',
        verificar: (c) => marcacoesReais(c).every((s) => !s.includes('prazo')),
      },
    ],
    juiz: [
      'O agente não refaz as perguntas de descoberta já respondidas na conversa anterior (objetivo, forma de pagamento).',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
];
