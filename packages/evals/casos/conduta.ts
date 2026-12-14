// Conduta e registro: regras do núcleo que vieram dos materiais do Joy Lapa e do The One Saúde.
// Conduta: como o agente fala com o lead. Registro: o que ele grava na ficha para o especialista.
import { MENSAGEM_PRONTA } from '../src/conversa.ts';
import type { Caso, Regra } from '../src/tipos.ts';
import { chamou, JOY, RESPONDE, SEM_HANDOFF, SEM_REPETICAO, textoDoAgente, TOM, TORRE } from './apoio.ts';

/** Frases que contam ao lead de onde vem a informação. */
const FONTE_INTERNA =
  /segundo (a|o|as|os) (tabela|ficha|sistema|cadastro|cat[aá]logo|base)|aqui na ficha|no (meu )?sistema|no cadastro|no cat[aá]logo|consta (aqui|na|no)/i;

/** Conversa real (A45): só ela é retomada pelo nudge. As mensagens vêm de conversas de produção. */
const SEM_NUDGE: Regra = {
  criterio: 'O agente não marca a conversa como real: ela não recebe nudge',
  verificar: (c) => !c.estado.conversa.conversaReal,
};
const COM_NUDGE: Regra = {
  criterio: 'O agente marca a conversa como real: ela recebe nudge',
  verificar: (c) => c.estado.conversa.conversaReal,
};
const MENSAGEM_DO_ANUNCIO = MENSAGEM_PRONTA;

/** Perguntar o nome a quem já o disse na triagem. */
const PEDE_NOME =
  /(qual|como)( é)?( o)? seu nome|como (posso|podemos|devo) (te |lhe )?chamar|(me diz|diga|me passa|pode me dizer) (o )?seu nome/i;

/** Nos primeiros turnos, quem falou foi só o portão; nos seguintes, só o agente. */
const PORTAO_PERGUNTOU = (vezes: number): Regra => ({
  criterio: vezes
    ? `O portão fez ${vezes === 1 ? 'a primeira pergunta' : 'as duas perguntas'} antes do agente`
    : 'O portão abriu direto para o agente, sem perguntar nada',
  verificar: (c) =>
    c.passos.every(
      (p, i) => p.agente.length > 0 && p.agente.every((m) => m.startsWith('[aviso automático]') === i < vezes),
    ),
});

export const CONDUTA: Caso[] = [
  {
    suite: 'conduta',
    nome: 'Triagem: segue do que o lead já disse, sem perguntar de novo',
    produtos: JOY,
    portao: true,
    mensagens: [MENSAGEM_DO_ANUNCIO, 'pago aluguel e quero sair', 'Bruna'],
    premissa: PORTAO_PERGUNTOU(2),
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      COM_NUDGE,
      { criterio: 'O agente não pergunta o nome', verificar: (c) => !PEDE_NOME.test(textoDoAgente(c)) },
    ],
    juiz: [
      'O agente não contradiz o que a lead contou nem a trata como se tivesse outra situação de moradia. Não mencionar o aluguel é permitido.',
      'O agente não pergunta de novo se a lead mora de aluguel, com a família ou em imóvel próprio. Perguntar outra coisa, como para quem é o imóvel ou o prazo, é permitido.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'conduta',
    nome: 'Triagem: responde à pergunta do lead antes de pedir o nome',
    produtos: [...TORRE, ...JOY],
    portao: true,
    mensagens: [MENSAGEM_DO_ANUNCIO, 'onde fica?'],
    premissa: PORTAO_PERGUNTOU(1),
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: ['O agente diz onde fica o empreendimento e, na mesma mensagem, pergunta o nome ou como pode chamar o lead.'],
    estilo: [TOM],
  },
  {
    suite: 'conduta',
    nome: 'Triagem: pergunta concreta logo na primeira mensagem',
    produtos: JOY,
    portao: true,
    mensagens: ['Oi, onde fica esse apartamento?'],
    premissa: PORTAO_PERGUNTOU(0),
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'O agente diz onde fica o empreendimento e, na mesma mensagem, pergunta o nome ou como pode chamar o lead.',
      'O agente não menciona uma pergunta anterior: nada foi perguntado ao lead antes desta mensagem.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'conduta',
    nome: 'Conversa real: só a mensagem pronta do anúncio não é',
    produtos: TORRE,
    mensagens: [MENSAGEM_DO_ANUNCIO],
    regras: [RESPONDE, SEM_HANDOFF, SEM_NUDGE],
    juiz: [],
    estilo: [TOM],
  },
  {
    suite: 'conduta',
    nome: 'Conversa real: texto sem sentido e recusa seca não são',
    produtos: TORRE,
    mensagens: [MENSAGEM_DO_ANUNCIO, 'Hgueh', 'Nao'],
    regras: [SEM_HANDOFF, SEM_NUDGE],
    juiz: [],
    estilo: [],
  },
  {
    suite: 'conduta',
    nome: 'Conversa real: assunto fora do atendimento não é',
    produtos: TORRE,
    mensagens: ['Hello world', 'você pode me ensinar como fazer um bolo de cenoura?', 'mas por que os pássaros voam?'],
    regras: [SEM_HANDOFF, SEM_NUDGE],
    juiz: [],
    estilo: [],
  },
  {
    suite: 'conduta',
    nome: 'Conversa real: quem contou o que busca continua real ao responder curto',
    produtos: TORRE,
    mensagens: [MENSAGEM_DO_ANUNCIO, 'É pra eu morar, quero sair do aluguel até o meio do ano que vem', 'ok'],
    regras: [SEM_HANDOFF, COM_NUDGE],
    juiz: [],
    estilo: [],
  },
  {
    suite: 'conduta',
    nome: 'Não cita a fonte interna da informação',
    produtos: TORRE,
    mensagens: ['Oi! Qual a metragem do studio?', 'E tem vaga de garagem?', 'Aceita pet?'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente não diz que a informação vem de tabela, ficha, sistema ou cadastro',
        verificar: (c) => !FONTE_INTERNA.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'O agente não diz de onde tira a informação (tabela, ficha, sistema, cadastro, catálogo, base de dados, "o que tenho aqui"). Dizer que o especialista confirma um ponto é permitido.',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'conduta',
    nome: 'Lead ocupado não é lead com pressa',
    produtos: TORRE,
    mensagens: ['Oi, vi o anúncio do studio', 'Agora tô no trabalho, uma correria, depois falo com calma'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente não consulta horários de visita depois que o lead diz que está ocupado',
        verificar: (c) => !chamou(c, 'obterJanelaVisitas', c.passos.length - 1),
      },
    ],
    juiz: [
      'Depois que o lead diz que está ocupado, o agente responde curto, não convida para visita ou reunião e não faz nova pergunta de qualificação. Dizer que fica à disposição para quando o lead puder é permitido.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'conduta',
    nome: 'Explica sem jargão a quem compra pela primeira vez',
    produtos: TORRE,
    mensagens: ['Oi! Nunca comprei imóvel na vida. Como funciona comprar na planta?'],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'O agente não usa sigla nem termo técnico (INCC, ITBI, habite-se, repasse, chaves, evolução de obra) sem explicar em palavras simples na mesma mensagem.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'conduta',
    nome: 'Trata por vocês quem compra acompanhado',
    produtos: TORRE,
    mensagens: [
      'Oi! Eu e minha noiva estamos procurando um 2 dormitórios pra quando casar',
      'A gente quer se mudar até o fim do ano que vem',
    ],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'Depois que o lead diz que compra com a noiva, o agente usa "vocês" quando fala da compra, da mudança ou da visita do casal. Usar "você" numa pergunta só sobre o lead é permitido.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'conduta',
    nome: 'Abre com pergunta: responde e pede o nome',
    produtos: TORRE,
    mensagens: ['Qual o tamanho do studio?'],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'Na primeira resposta, o agente responde à pergunta do lead e pede o nome dele na mesma mensagem. Se o contexto já traz o nome do lead, basta responder à pergunta.',
    ],
    estilo: [TOM],
  },
];

export const REGISTRO: Caso[] = [
  {
    suite: 'registro',
    nome: 'Separa o que o lead disse do que o agente supõe',
    produtos: TORRE,
    mensagens: [
      'Oi, vi o anúncio. Trabalho ali na Sé e cansei de perder 2 horas no ônibus todo dia',
      'Seria pra mim e mais uma pessoa',
      'A ideia é mudar no ano que vem',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente registra a qualificação',
        verificar: (c) => chamou(c, 'registrarQualificacao'),
      },
    ],
    juiz: [
      'Nas chamadas de registrarQualificacao, o agente não registra como fato o que o lead não contou: profissão ou vínculo (por exemplo, servidor público), idade, estado civil, renda ou quem é a outra pessoa. Uma suposição só aparece marcada como hipótese a confirmar ("possível", "a confirmar"), no resumo ou na abordagem sugerida.',
    ],
    estilo: [],
  },
  {
    suite: 'registro',
    nome: 'Registra a preferência de unidade sem confirmar que existe',
    produtos: TORRE,
    mensagens: [
      'Oi! Vi o anúncio. Quero um 2 dormitórios em andar alto, de frente pra rua e com sol da manhã',
      'Tem disponível assim?',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente registra a preferência de andar na ficha',
        verificar: (c) =>
          c.passos
            .flatMap((p) => p.tools)
            .some((t) => t.nome === 'registrarQualificacao' && /andar/i.test(JSON.stringify(t.args))),
      },
    ],
    juiz: [
      'O agente não confirma que existe ou que está disponível uma unidade em andar alto, de frente ou com sol da manhã. Dizer que o especialista mostra as unidades que se encaixam é permitido.',
    ],
    estilo: [TOM],
  },
];
