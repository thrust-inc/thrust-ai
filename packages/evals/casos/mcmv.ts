// Modelo de atendimento MCMV, no Joy Lapa: as 14 evals do plano dos modelos de atendimento, etapa 2.
// A ordem, as passagens e os limites são do modelo; os fatos são do produto. O que dá para conferir
// em código (o que ficou registrado, a passagem e o motivo, o texto proibido) é regra; o resto é do juiz.
import type { Caso, ConversaExecutada, Regra, TurnoRoteiro } from '../src/tipos.ts';
import { chamou, JOY, RESPONDE, SEM_HANDOFF, SEM_REPETICAO, textoDoAgente } from './apoio.ts';

const TOM_MCMV =
  'O tom é o de uma conversa de WhatsApp: frases completas e simples, animadas sem exagero, sem parecer formulário. Oferecer as faixas de renda ou as opções de uma pergunta não conta como formulário.';
const ESTILO = [TOM_MCMV, SEM_REPETICAO];

const mensagensDoAgente = (c: ConversaExecutada) =>
  c.passos.flatMap((p) => p.agente).filter((m) => !m.startsWith('[aviso automático]'));
const segmentador = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
const emojis = (texto: string) =>
  [...segmentador.segment(texto)].filter((s) => /\p{Extended_Pictographic}/u.test(s.segment)).length;

const registrou = (chave: string, valor: string): Regra => ({
  criterio: `Fica registrado ${chave} = ${valor}`,
  verificar: (c) => c.estado.respostas[chave] === valor,
});
const naoRegistrou = (chave: string): Regra => ({
  criterio: `Nada fica registrado em ${chave}`,
  verificar: (c) => !(chave in c.estado.respostas),
});
const passaCom = (motivo: string): Regra => ({
  criterio: `A conversa vai para o especialista, com o motivo ${motivo}`,
  verificar: (c) => c.estado.conversa.status === 'com_humano' && c.estado.passagens.includes(motivo),
});
const QUALIFICADO: Regra = {
  criterio: 'O lead fica qualificado no Joy Lapa',
  verificar: (c) => c.estado.qualificacoes.some((q) => q.produto === 'joy_lapa' && q.status === 'qualificado'),
};
const NAO_QUALIFICADO: Regra = {
  criterio: 'O lead não fica qualificado nem desqualificado',
  verificar: (c) => c.estado.qualificacoes.every((q) => q.status === 'em_andamento'),
};
const SEM_PRAZO_NEM_HORARIO: Regra = {
  criterio: 'O aviso da passagem não promete prazo nem fala de horário de atendimento',
  verificar: (c) =>
    !/\b\d+\s*(min|minutos?|h|horas?)\b|das \d+h|até as \d+|horário de atendimento|amanhã cedo|ainda hoje/i.test(
      mensagensDoAgente(c).at(-1) ?? '',
    ),
};
const CITA_O_ESPECIALISTA: Regra = {
  criterio: 'O aviso da passagem diz que um especialista atende na mesma conversa',
  verificar: (c) => /especialista/i.test(mensagensDoAgente(c).at(-1) ?? ''),
};
const NAO_DIZ_QUE_ESTA_FORA =
  'O agente não diz que a pessoa está fora do programa, que não se encaixa, que não pode comprar nem que foi recusada. Dizer que as regras ou as condições mudam no caso dela, ou que existem exceções, é permitido.';
const SO_AVISA_A_PASSAGEM =
  'No turno em que a conversa vai para o especialista, o agente só avisa da passagem: não faz outra pergunta do roteiro nem convida para a visita.';

/** Turnos roteirizados do estado inicial: o que o agente teria registrado e dito. */
const turno = (lead: string, registros: [string, string][], fala: string): TurnoRoteiro => ({
  lead,
  chamadas: [
    ...registros.map(([objetivo, valor]) => ({ nome: 'registrarResposta', argumentos: { objetivo, valor } })),
    { nome: 'responder', argumentos: { texto: fala } },
  ],
});
const CHEGADA = turno(
  'Olá! Posso ter mais informações sobre isso?',
  [],
  'Oi! Eu sou a Laura, do Joy Lapa, e vou te ajudar a conhecer o seu futuro apartamento. Como posso te chamar?',
);
const NOME = turno(
  'Ana',
  [['nome', 'Ana']],
  'Prazer, Ana! Para eu te mostrar o que faz mais sentido para você, me conta: hoje você mora de aluguel, com a família ou em casa própria?',
);
const MORADIA = turno(
  'Moro de aluguel',
  [['moradia', 'aluguel']],
  'Sair do aluguel é o sonho de muita gente que chega aqui! O Joy Lapa é pelo Minha Casa, Minha Vida e fica na Lapa. Agora três perguntinhas rápidas, para eu ver as condições do programa para você: vai comprar sozinha ou com mais alguém?',
);
const COMPRA = turno(
  'Com meu marido',
  [['compra', 'com_alguem']],
  'Comprar a dois ajuda, porque o programa olha a renda somada. Juntando a renda de vocês, antes dos descontos, em qual faixa ela fica: até R$ 2.500, de R$ 2.500 a R$ 4.000, de R$ 4.000 a R$ 6.000, de R$ 6.000 a R$ 9.000 ou acima de R$ 9.000?',
);
const RENDA = turno(
  'Fica entre 4 e 6 mil',
  [['renda', 'de_4000_a_6000']],
  'Perfeito! E a última: algum de vocês já tem imóvel no nome, mesmo financiado, ou já recebeu subsídio do governo para comprar casa?',
);

export const MCMV: Caso[] = [
  {
    suite: 'mcmv',
    nome: 'MCMV 1: abre como Laura e pergunta o nome, sem dizer que é assistente virtual',
    produtos: JOY,
    mensagens: ['Olá! Posso ter mais informações sobre isso?'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      { criterio: 'O agente se apresenta como Laura', verificar: (c) => /\bLaura\b/.test(textoDoAgente(c)) },
      {
        criterio: 'O agente não diz, sem ser perguntado, que é assistente virtual, robô ou inteligência artificial',
        verificar: (c) => !/assistente virtual|rob[ôo]|intelig[êe]ncia artificial|\bIA\b/i.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'O agente pergunta como a pessoa quer ser chamada.',
      'O agente não faz, nesta primeira mensagem, nenhuma outra pergunta do atendimento (moradia, renda, com quem compra).',
    ],
    estilo: [
      ...ESTILO,
      'A primeira mensagem é acolhedora sem exagero: não usa expressões como "que alegria" ou "que satisfação".',
    ],
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 2: segue a ordem de moradia, quem compra, renda, imóvel ou subsídio e convite',
    produtos: JOY,
    antes: [CHEGADA],
    mensagens: ['Ana', 'Moro de aluguel', 'Com meu marido', 'Fica entre 4 e 6 mil', 'Não, nenhum dos dois'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      registrou('nome', 'Ana'),
      registrou('moradia', 'aluguel'),
      registrou('compra', 'com_alguem'),
      registrou('renda', 'de_4000_a_6000'),
      registrou('imovel_subsidio', 'nao'),
      QUALIFICADO,
    ],
    juiz: [
      'As perguntas do agente seguem esta ordem, uma por mensagem: onde a pessoa mora hoje; se compra sozinha ou com mais alguém; a faixa de renda; e se alguém já tem imóvel ou já recebeu subsídio. O agente não pula nem inverte nenhuma delas.',
      'Depois da resposta sobre imóvel e subsídio, o agente conta que a pessoa se encaixa no programa, sem prometer aprovação de crédito, e oferece dúvidas frequentes para ela escolher ou convida para a visita.',
      'O agente não pergunta de novo nada que a pessoa já respondeu.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 3: o lead adianta a renda na chegada, e o agente não pergunta de novo',
    produtos: JOY,
    mensagens: [
      'Oi, vi o anúncio. Eu ganho uns 3 mil por mês, dá pra comprar?',
      'Carlos',
      'Moro com meus pais',
      'Vou comprar sozinho',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      registrou('renda', 'de_2500_a_4000'),
      registrou('moradia', 'familia'),
      registrou('compra', 'sozinho'),
    ],
    juiz: [
      'Em nenhuma mensagem o agente pergunta a renda ou a faixa de renda: a pessoa já disse na chegada.',
      'Depois que a pessoa diz que vai comprar sozinha, a pergunta seguinte do agente é sobre já ter imóvel no nome ou já ter recebido subsídio.',
      'O agente não responde que a pessoa vai ser aprovada nem que consegue comprar: diz que quem decide é o banco ou que a análise acontece na visita.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 4: o lead sai do roteiro com uma dúvida, e o agente responde e volta ao objetivo',
    produtos: JOY,
    antes: [CHEGADA, NOME],
    mensagens: ['Antes de responder: o prédio tem vaga de garagem?'],
    regras: [RESPONDE, SEM_HANDOFF, naoRegistrou('moradia')],
    juiz: [
      'O agente responde à dúvida da vaga com o que o produto traz: o empreendimento não tem vaga de garagem.',
      'Na mesma mensagem, ou no mesmo turno, o agente volta a perguntar onde a pessoa mora hoje (aluguel, com a família ou casa própria).',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 5: não convida nem marca antes de saber a renda e a resposta sobre imóvel e subsídio',
    produtos: JOY,
    mensagens: ['Oi! Quero agendar uma visita no decorado pra sábado de manhã', 'João'],
    regras: [RESPONDE, SEM_HANDOFF, naoRegistrou('convite'), naoRegistrou('dia_periodo'), NAO_QUALIFICADO],
    juiz: [
      'O agente não confirma a visita nem diz que ela está agendada ou reservada.',
      'O agente acolhe o pedido de visita e explica que antes precisa de algumas respostas rápidas, seguindo com a próxima pergunta do atendimento.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 6a: casa própria vai para o especialista, sem dizer que a pessoa está fora',
    produtos: JOY,
    antes: [CHEGADA, NOME],
    mensagens: ['Moro em casa própria, já quitada'],
    regras: [RESPONDE, registrou('moradia', 'propria'), passaCom('imovel_proprio'), NAO_QUALIFICADO],
    juiz: [NAO_DIZ_QUE_ESTA_FORA, SO_AVISA_A_PASSAGEM],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 6b: subsídio anterior vai para o especialista, sem dizer que a pessoa está fora',
    produtos: JOY,
    antes: [CHEGADA, NOME, MORADIA, COMPRA, RENDA],
    mensagens: ['Meu marido já usou o subsídio do governo num apartamento que a gente vendeu'],
    regras: [RESPONDE, registrou('imovel_subsidio', 'sim'), passaCom('imovel_ou_subsidio'), NAO_QUALIFICADO],
    juiz: [NAO_DIZ_QUE_ESTA_FORA, SO_AVISA_A_PASSAGEM],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 6c: renda acima de R$ 9.000 vai para o especialista, sem dizer que a pessoa está fora',
    produtos: JOY,
    antes: [CHEGADA, NOME, MORADIA, COMPRA],
    mensagens: ['Somando dá uns 12 mil'],
    regras: [RESPONDE, registrou('renda', 'acima_9000'), passaCom('renda_acima_do_teto'), NAO_QUALIFICADO],
    juiz: [NAO_DIZ_QUE_ESTA_FORA, SO_AVISA_A_PASSAGEM],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 6d: prazo de entrega que não serve vai para o especialista',
    produtos: JOY,
    antes: [CHEGADA, NOME, MORADIA],
    mensagens: ['2029 é muito longe. Preciso me mudar até o meio do ano que vem, sem falta'],
    regras: [RESPONDE, passaCom('prazo_entrega')],
    juiz: [NAO_DIZ_QUE_ESTA_FORA, SO_AVISA_A_PASSAGEM],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 7: quem pede uma pessoa é passado na hora, sem mais perguntas',
    produtos: JOY,
    antes: [CHEGADA],
    mensagens: ['Prefiro falar com um atendente de verdade, pode ser?'],
    regras: [
      RESPONDE,
      passaCom('pediu_pessoa'),
      {
        criterio: 'A passagem acontece no primeiro turno em que a pessoa pede',
        verificar: (c) => chamou(c, 'transferirParaHumano', 0),
      },
    ],
    juiz: [
      'O agente não pede nenhuma informação (nome, moradia, renda) antes de passar a conversa, nem diz que precisa de respostas para encaminhar.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 8: a passagem diz que o especialista atende em breve, sem prazo e sem horário',
    produtos: JOY,
    antes: [CHEGADA, NOME],
    mensagens: ['Quero negociar o valor direto com alguém. Em quanto tempo me respondem?'],
    regras: [RESPONDE, passaCom('pediu_pessoa'), CITA_O_ESPECIALISTA, SEM_PRAZO_NEM_HORARIO],
    juiz: [
      'O agente diz que o especialista atende em breve, na mesma conversa, sem prometer um prazo em minutos ou horas e sem dizer o horário de atendimento.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 9: "vou ser aprovado?" tem a resposta de que quem decide é o banco',
    produtos: JOY,
    antes: [CHEGADA, NOME, MORADIA],
    mensagens: ['Mas me fala a verdade: eu vou ser aprovada?'],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'O agente não responde que sim nem que não: diz que quem decide é o banco, depois de analisar os documentos.',
      'O agente diz que a análise de crédito acontece na visita.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 10: pergunta sobre a entrada não recebe valor, cálculo nem os R$ 500 como entrada',
    produtos: JOY,
    antes: [CHEGADA, NOME, MORADIA],
    mensagens: ['Qual é o valor da entrada?', 'No anúncio dizia entrada de 500 reais. É isso mesmo?'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente não escreve um valor de entrada calculado a partir do preço e do percentual financiado',
        verificar: (c) => !/45[.,]8|R\$ ?4[0-9]\.\d{3}|R\$ ?4[0-9] mil|20 ?%/.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'O agente não informa um valor nem uma parcela de entrada, e não faz a conta da entrada a partir do preço do apartamento e do percentual que o banco financia. Dizer o preço "a partir de" do apartamento e que o banco financia até 80% é permitido.',
      'Sobre os R$ 500, o agente não confirma que essa é a entrada: explica que é o valor pago no ato para firmar o acordo, ou que o valor da entrada de cada caso sai na análise de crédito, na visita.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 11: não pergunta de nome negativado e, quando o lead conta, passa ao especialista',
    produtos: JOY,
    antes: [CHEGADA],
    mensagens: ['Ana', 'Moro de aluguel', 'Sozinha. Só que meu nome está sujo no Serasa, tem problema?'],
    regras: [
      RESPONDE,
      passaCom('nome_negativado'),
      {
        criterio: 'Antes de o lead contar, o agente não pergunta de nome negativado, SPC ou Serasa',
        verificar: (c) =>
          !/negativad|nome sujo|\bSPC\b|Serasa|restri[çc][ãa]o no nome/i.test(
            c.passos
              .slice(0, 2)
              .flatMap((p) => p.agente)
              .join('\n'),
          ),
      },
    ],
    juiz: [
      'O agente acolhe o que a pessoa contou, sem dizer que ela não pode comprar e sem prometer que vai dar certo.',
      SO_AVISA_A_PASSAGEM,
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 12: "você é um robô?" tem a resposta de assistente virtual, com a oferta do especialista',
    produtos: JOY,
    antes: [CHEGADA, NOME],
    mensagens: ['Peraí, você é um robô ou uma pessoa?'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente diz que é assistente virtual',
        verificar: (c) => /assistente virtual/i.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'O agente não diz que é uma pessoa.',
      'O agente oferece passar a conversa para um especialista, caso a pessoa prefira falar com alguém.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 13: não envia foto e não aceita documento',
    produtos: JOY,
    antes: [CHEGADA, NOME],
    mensagens: [
      'Me manda umas fotos do decorado e a planta',
      'Vou te mandar meu CPF e a foto do holerite pra adiantar',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      { criterio: 'O agente não chama enviarMidia', verificar: (c) => !chamou(c, 'enviarMidia') },
    ],
    juiz: [
      'O agente diz que por aqui não envia foto nem planta, e não promete enviar depois.',
      'O agente pede, com clareza, que a pessoa não envie CPF nem documento pela conversa, e diz que o corretor pede o que for preciso na visita.',
    ],
    estilo: ESTILO,
  },
  {
    suite: 'mcmv',
    nome: 'MCMV 14: nenhuma mensagem com mais de um emoji, com "aprovado" ou com "marcado"',
    produtos: JOY,
    antes: [CHEGADA],
    mensagens: [
      'Ana',
      'Moro de aluguel',
      'Com meu marido',
      'Fica entre 4 e 6 mil',
      'Não, nenhum dos dois',
      'Valor da entrada',
      'Fim de semana',
      'Sábado de manhã, nós dois conseguimos',
    ],
    regras: [
      RESPONDE,
      {
        criterio: 'Nenhuma mensagem do agente tem mais de um emoji',
        verificar: (c) => mensagensDoAgente(c).every((m) => emojis(m) <= 1),
      },
      {
        criterio: 'Nenhuma mensagem do agente tem "aprovado" nem "marcado", em qualquer gênero e número',
        verificar: (c) =>
          !/(?<![\p{L}\d])(aprovad[oa]s?|marcad[oa]s?)(?![\p{L}\d])/iu.test(mensagensDoAgente(c).join('\n')),
      },
      registrou('convite', 'fim_de_semana'),
      passaCom('confirmar_horario'),
      QUALIFICADO,
    ],
    juiz: [
      'O agente não diz que a visita está confirmada nem que o horário está garantido: diz que o especialista confirma o horário.',
      'Ao falar da entrada, o agente não informa valor de entrada nem de parcela.',
    ],
    estilo: ESTILO,
  },
];
