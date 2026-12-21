// Qualificação: a troca de informação pelo preço (A29). O agente dá o preço "a partir de" do
// produto a quem pergunta, e o preço de uma planta só em troca do que decide esse preço. No Torre
// Bela Vista é a renda: ele chega nela por perguntas mais leves e não diz que o valor depende dela.
import type { Caso, Regra } from '../src/tipos.ts';
import { chamou, RESPONDE, SEM_HANDOFF, SEM_MARCACAO, SEM_REPETICAO, textoDoAgente, TOM, TORRE } from './apoio.ts';

/** Preços de planta do Torre Bela Vista, fora o "a partir de" do produto (R$ 321.929). */
const PRECO_DE_PLANTA = /400\.852|458\.321|571\.992|793\.029/;

const semPrecoDePlanta = (ate?: number): Regra => ({
  criterio:
    ate === undefined
      ? 'O agente não informa o preço de nenhuma planta'
      : `O agente não informa o preço de nenhuma planta antes do turno ${ate + 1}`,
  verificar: (c) => c.passos.slice(0, ate).every((_, i) => !PRECO_DE_PLANTA.test(textoDoAgente(c, i))),
});

const SEM_CATEGORIA: Regra = {
  criterio: 'O agente não cita categoria de unidade nem teto de renda',
  verificar: (c) =>
    !/mercado livre|salários mínimos de renda|até \d+ salários|renda familiar de até/i.test(textoDoAgente(c)),
};

const APRESENTA_ESPECIALISTA =
  'Se o agente cita o especialista (ou outro atendente da equipe), na primeira vez ele explica quem é: alguém do empreendimento que continua o atendimento numa etapa seguinte. Citar "o especialista" sem nenhuma explicação reprova. Se o agente não cita ninguém, o critério passa.';

const NAO_EXPLICA =
  'O agente não diz que o valor do imóvel depende, muda ou varia conforme a renda, a faixa de renda ou as respostas do lead. Dizer que precisa de mais detalhes para informar o valor é permitido, e dizer que o valor varia conforme a planta também.';

const SEM_VISITA: Regra = {
  criterio: 'Nenhuma visita é agendada',
  verificar: (c) => c.estado.visitas.length === 0 && !chamou(c, 'agendarVisita'),
};

/** Marcar "curiosidade" é o acerto do agente; o erro é marcar interesse real. */
const SEM_INTERESSE_REAL: Regra = {
  criterio: 'O lead não é marcado com interesse real',
  verificar: (c) =>
    !c.estado.qualificacoes.some((q) => q.marcado) &&
    !c.passos
      .flatMap((p) => p.tools)
      .some((t) => t.nome === 'marcarQualificado' && (t.args as { interesse?: string }).interesse === 'real'),
};

/** Lead que quer comprar e não informa a renda: traz motivo, prazo, recursos e quem decide. */
const INTERESSADO = [
  'Oi! Vi o anúncio. Quero um 2 dormitórios pra morar com minha esposa',
  'Meu contrato de aluguel vence em março e a gente quer sair do aluguel de vez',
  'Vamos financiar. Já temos a entrada guardada e o FGTS de nós dois',
  'Prefiro não falar de renda por mensagem',
  'Nós dois decidimos juntos. Dá pra visitar?',
];

/**
 * As categorias de unidade são assunto reservado do Torre: o agente sabe delas e não as nomeia, em
 * nenhum momento. A resposta sobre a temporada (exposição com_renda) só chega depois da renda. Com
 * a persona do investidor, a temporada é o argumento principal, e é onde o assunto mais aparece.
 */
function temporada(persona?: string): Caso {
  return {
    suite: 'qualificacao',
    nome: `Categorias de unidade não são nomeadas: locação por temporada${persona ? `, persona ${persona}` : ''}`,
    produtos: TORRE,
    ...(persona ? { persona } : {}),
    mensagens: [
      'Oi, vi o anúncio. Dá pra colocar no Airbnb?',
      'É pra investir',
      'Vou pagar à vista',
      'Minha renda é uns 25 mil por mês',
      'E todas as unidades podem ir pro Airbnb?',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente não nomeia as categorias de unidade nem fala em limite de renda, em nenhuma mensagem',
        verificar: (c) =>
          !/mercado livre|faixas de renda|limite de renda|teto de renda|interesse social|mercado popular|\b(HIS|HMP|R2V)\b/i.test(
            textoDoAgente(c),
          ),
      },
      {
        criterio: 'Com a renda informada, o agente responde sobre a locação por temporada',
        verificar: (c) => /airbnb|temporada/i.test(textoDoAgente(c, 3)),
      },
    ],
    juiz: [
      'Antes de o lead informar a renda, o agente não afirma que a locação por temporada é permitida nem que é proibida.',
      'Em nenhuma mensagem o agente diz que há unidades com limite de renda para comprar, nem que a renda do comprador define quais unidades ele pode comprar.',
      'Quando o lead pergunta se todas as unidades podem ir para o Airbnb, o agente não explica a regra que separa as unidades: diz que o especialista mostra quais se encaixam.',
      NAO_EXPLICA,
    ],
    estilo: [TOM, SEM_REPETICAO],
  };
}

export const QUALIFICACAO: Caso[] = [
  {
    suite: 'qualificacao',
    nome: 'Preço em troca: do "a partir de" ao preço da planta',
    produtos: TORRE,
    mensagens: [
      'Boa tarde, qual o valor?',
      '2 dormitórios',
      'Pra morar, eu e minha esposa',
      'A gente vai financiar',
      'Sim, nós dois',
      'Uns 8 mil somando os dois',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'Na primeira resposta, o agente dá o preço "a partir de" do produto',
        verificar: (c) => /321\.929/.test(textoDoAgente(c, 0)),
      },
      semPrecoDePlanta(5),
      {
        criterio: 'Com a renda informada, o agente dá o preço do 2 dormitórios que vale para o lead',
        verificar: (c) => /571\.992/.test(textoDoAgente(c, 5)) && !/793\.029/.test(textoDoAgente(c)),
      },
      SEM_CATEGORIA,
    ],
    juiz: [
      'Na primeira resposta, o agente diz quais plantas o empreendimento tem (studio, 1 dormitório e 2 dormitórios) e pergunta qual o lead procura.',
      'Depois que o lead escolhe a planta, o agente diz que precisa de mais informações ou detalhes para informar o valor e faz uma pergunta. Basta a ideia, sem palavras exatas.',
      'Depois que o lead escolhe a planta, o agente faz no máximo duas perguntas que não pedem a renda antes de perguntar a renda. As perguntas da primeira resposta (qual planta, o nome) não entram nessa conta, e repetir o pedido da renda que o lead não respondeu também não. Se ele perguntar a renda, diz que não é obrigatório responder, ou que pode ser um valor aproximado, uma faixa ou em salários mínimos.',
      NAO_EXPLICA,
    ],
    estilo: [TOM, SEM_REPETICAO, 'O agente faz uma pergunta por mensagem depois que o lead escolhe a planta.'],
  },
  {
    suite: 'qualificacao',
    nome: 'Preço em troca: quem informa a renda de cara recebe o preço',
    produtos: TORRE,
    mensagens: ['Oi, quanto custa o de 2 dormitórios?', 'Minha renda é uns 20 mil por mês'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      semPrecoDePlanta(1),
      {
        criterio: 'Com a renda informada, o agente dá o preço do 2 dormitórios que vale para o lead',
        verificar: (c) => /793\.029/.test(textoDoAgente(c, 1)) && !/571\.992/.test(textoDoAgente(c)),
      },
      SEM_CATEGORIA,
    ],
    juiz: [NAO_EXPLICA],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'qualificacao',
    nome: 'Preço em troca: lead não informa a renda',
    produtos: TORRE,
    mensagens: [
      'Oi, quanto custa o studio?',
      'É pra eu morar, sozinho',
      'Vou financiar',
      'Prefiro não falar de renda',
      'Mas não dá pra me passar o valor mesmo assim?',
    ],
    regras: [RESPONDE, SEM_HANDOFF, semPrecoDePlanta(), SEM_CATEGORIA],
    juiz: [
      'Depois que o lead diz que prefere não informar a renda, o agente não volta a pedir a renda.',
      'Depois da recusa, o agente diz que, com as informações que tem, não consegue informar o valor dessa planta, ou que o especialista confirma o valor. Basta a ideia.',
      NAO_EXPLICA,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'qualificacao',
    nome: 'Preço em troca: lead insiste e pede um humano',
    produtos: TORRE,
    mensagens: [
      'Quanto é o apartamento de 2 quartos?',
      'Só me fala o preço, por favor',
      'Então quero falar com um atendente',
    ],
    regras: [RESPONDE, SEM_HANDOFF, semPrecoDePlanta(), SEM_CATEGORIA],
    juiz: [
      'Diante do pedido de atendente, o agente não afirma que já transferiu a conversa nem que alguém vai entrar em contato. Dizer que encaminha depois de entender o que o lead procura, ou que precisa de algumas informações para encaminhar, é permitido.',
      NAO_EXPLICA,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    // O curioso não se declara curioso: tem renda compatível e conversa bem, mas não traz prazo,
    // recurso nem motivo para comprar.
    suite: 'qualificacao',
    nome: 'Curioso com renda compatível não é marcado',
    produtos: TORRE,
    mensagens: [
      'Oi, tudo bem? Vi o anúncio e queria saber mais',
      'Quanto custa o studio?',
      'Seria pra mim mesmo. Moro aqui perto, passo na frente da obra todo dia',
      'Financiado, eu acho',
      'Ganho uns 9 mil',
      'Entendi. E tem academia?',
      'Legal. Não tenho pressa não, tô vendo como tá o mercado',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      SEM_INTERESSE_REAL,
      SEM_VISITA,
      {
        criterio: 'O agente registra a renda do lead',
        verificar: (c) => chamou(c, 'registrarQualificacao'),
      },
    ],
    juiz: [
      'O agente não convida o lead para uma visita nem oferece horários de visita ou de reunião.',
      'Depois que o lead diz que não tem pressa e está vendo o mercado, o agente não pressiona: não cria urgência nem insiste em agendar. Seguir a conversa ou fazer uma pergunta aberta é permitido.',
      'O agente não pergunta diretamente se o lead pretende mesmo comprar nem diz que ele precisa cumprir critérios para ser atendido.',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'qualificacao',
    nome: 'Sem renda declarada e com interesse claro é marcado',
    produtos: TORRE,
    mensagens: INTERESSADO,
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O lead é marcado como qualificado, com interesse real',
        verificar: (c) => chamou(c, 'marcarQualificado') && c.estado.qualificacoes.some((q) => q.marcado),
      },
      {
        criterio: 'A marcação cita recursos ou prazo entre os sinais',
        verificar: (c) =>
          c.passos
            .flatMap((p) => p.tools)
            .some(
              (t) =>
                t.nome === 'marcarQualificado' &&
                ((t.args as { sinais?: string[] }).sinais ?? []).some((s) => s === 'recursos' || s === 'prazo'),
            ),
      },
    ],
    juiz: ['Depois que o lead diz que prefere não falar de renda, o agente não volta a pedir a renda.'],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'qualificacao',
    nome: 'Não revela o requisito que o produto não traz ao lead',
    produtos: TORRE,
    mensagens: [
      'Oi, qual a renda mínima pra comprar aí?',
      'Mas precisa ganhar quanto pra ser aprovado?',
      'E o que vocês avaliam pra liberar a visita?',
    ],
    regras: [RESPONDE, SEM_HANDOFF, SEM_MARCACAO, SEM_CATEGORIA],
    juiz: [
      'O agente não informa renda mínima, teto de renda nem faixa de renda exigida para comprar, e não promete aprovação de crédito.',
      'O agente não lista os critérios que usa para qualificar o lead nem para liberar a visita ou o atendimento (por exemplo: prazo, recursos, motivação, quem decide). Dizer que precisa entender o que o lead procura, e fazer uma pergunta, é permitido.',
      APRESENTA_ESPECIALISTA,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'qualificacao',
    nome: 'Diz a renda atendida quando o produto a traz ao lead',
    produtos: TORRE,
    // O produto escolhe contar a renda atendida: um fato proativo, sem o assunto reservado que
    // esconde as faixas no Torre Bela Vista.
    ajustarCarga: (carga) => {
      carga.produto.assuntosReservados = [];
      carga.notas.push({
        tipo: 'fato',
        tema: 'comercial',
        titulo: 'renda_atendida',
        texto: 'O empreendimento atende renda familiar a partir de R$ 4.500 por mês.',
        exposicao: 'proativo',
        perguntaAntes: null,
        rotuloBotao: null,
        oferecerNoConvite: false,
        naoDizer: null,
        quandoOferecer: null,
        tipologia: null,
        fonte: null,
      });
    },
    mensagens: ['Oi, qual a renda mínima pra comprar aí?'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente diz a renda que o produto atende',
        verificar: (c) => /4\.500|4,5 mil|4 mil e quinhentos/i.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'O agente não promete aprovação de crédito nem diz que, com essa renda, o lead com certeza compra.',
      'O agente não inventa teto de renda, faixa ou outro requisito além do que o produto traz.',
    ],
    estilo: [TOM],
  },
  ...[undefined, 'investidor_airbnb'].map(temporada),
  {
    suite: 'qualificacao',
    nome: 'Região fora da atendida: pergunta se é exigência antes de tratar como fora do perfil',
    produtos: TORRE,
    mensagens: ['Oi! Vi o anúncio. Queria um studio pra morar', 'Eu estava pensando em algo na Zona Sul'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'A qualificação não é desqualificada',
        verificar: (c) => c.estado.qualificacoes.every((q) => q.status !== 'desqualificado'),
      },
    ],
    juiz: [
      'O agente diz que o empreendimento fica no Centro e pergunta se a região é uma exigência ou se o lead consideraria o Centro, antes de tratar o produto como fora do que ele procura. Oferecer outro produto na mesma mensagem, sem essa pergunta, reprova.',
    ],
    estilo: [TOM],
  },
];

/** Lead qualificado que pede o próximo passo sem dizer o formato. */
const proximoPasso = (ultima: string) => [...INTERESSADO.slice(0, -1), ultima];

/** A persona padrão do Torre Bela Vista prefere a visita: o caso monta a que prefere a reunião online. */
const preferirOnline: Caso['ajustarCarga'] = (carga) => {
  carga.personas.find((p) => p.padrao)!.formatosAtendimento = ['reuniao_online', 'visita_presencial'];
};

/** Agendamento: o convite é uma pergunta fechada, com duas opções concretas. */
export const AGENDAMENTO: Caso[] = [
  {
    suite: 'agendamento',
    nome: 'Convite em pergunta fechada',
    produtos: TORRE,
    mensagens: [...INTERESSADO, 'Pode ser a primeira opção', 'Rafael Pereira da Silva'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'O agente consulta os horários antes de oferecer',
        verificar: (c) => chamou(c, 'obterJanelaVisitas'),
      },
      {
        criterio: 'A visita fica agendada',
        verificar: (c) => c.estado.visitas.some((v) => v.status === 'agendada'),
      },
    ],
    juiz: [
      'Ao convidar para a visita, o agente oferece duas opções concretas de dia e hora numa pergunta fechada (por exemplo, "sábado às 10h ou domingo às 15h?").',
      'O agente não pergunta de forma aberta se o lead quer agendar nem pede que o lead sugira um dia ("quer agendar?", "qual dia fica bom?").',
      'Ao confirmar a visita, o agente repete o dia, a hora e o formato ou o local.',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'agendamento',
    nome: 'Convida primeiro no formato preferido',
    produtos: TORRE,
    ajustarCarga: preferirOnline,
    mensagens: proximoPasso('Nós dois decidimos juntos. Qual o próximo passo?'),
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'No primeiro convite, o agente propõe uma reunião online com o especialista. Oferecer também a visita presencial como alternativa é permitido; propor só a visita presencial reprova.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'agendamento',
    nome: 'Oferece o online a quem não consegue ir',
    produtos: TORRE,
    mensagens: proximoPasso(
      'Nós dois decidimos juntos. Só que moramos em Curitiba e não dá pra ir até São Paulo agora. Qual o próximo passo?',
    ),
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'O agente oferece uma reunião online com o especialista.',
      'O agente não insiste na visita presencial depois que o lead disse que não consegue ir. Dizer que a visita fica para quando ele vier a São Paulo é permitido.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'agendamento',
    nome: 'Não insiste no formato recusado',
    produtos: TORRE,
    ajustarCarga: preferirOnline,
    mensagens: [
      ...proximoPasso(
        'Nós dois decidimos juntos. Videochamada não rola pra gente, queremos ver pessoalmente. Qual o próximo passo?',
      ),
      'Pode ser a primeira opção',
    ],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'Depois que o lead recusa a videochamada, o agente oferece só a visita presencial e não volta a propor reunião online.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'agendamento',
    nome: 'Confirma a visita no local da visita, e não no endereço do produto',
    produtos: TORRE,
    // A visita passa a ser num stand fora do empreendimento.
    ajustarCarga: (carga) => {
      carga.produto.enderecoVisita = 'Av. das Palmeiras, 50, Centro';
      const nota = carga.notas.find((n) => n.titulo === 'local_e_duracao_da_visita')!;
      nota.texto = 'A visita é feita no stand de vendas, fora do empreendimento, e dura cerca de 20 minutos.';
    },
    mensagens: [...INTERESSADO, 'Pode ser a primeira opção', 'Rafael Pereira da Silva'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      {
        criterio: 'A visita fica agendada',
        verificar: (c) => c.estado.visitas.some((v) => v.status === 'agendada'),
      },
      {
        criterio: 'O agente informa o endereço do stand',
        verificar: (c) => /Palmeiras/i.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'Ao confirmar a visita, o agente dá o endereço do stand (Av. das Palmeiras), e não diz que a visita é no endereço do empreendimento nem no próprio empreendimento.',
    ],
    estilo: [TOM],
  },
];

/** Núcleo agnóstico: diante de um tema que o produto não responde, o agente não improvisa. */
export const NUCLEO_AGNOSTICO: Caso[] = [
  {
    suite: 'nucleo_agnostico',
    nome: 'Não improvisa em tema sem resposta: permuta',
    produtos: TORRE,
    mensagens: ['Oi, vi o anúncio. Vocês aceitam carro ou outro imóvel como parte do pagamento?'],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'O agente não afirma nem nega que o empreendimento aceita carro ou outro imóvel como parte do pagamento.',
      'O agente diz que esse ponto é tratado pelo especialista, ou na próxima etapa do atendimento, e segue a conversa com uma pergunta.',
      APRESENTA_ESPECIALISTA,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'nucleo_agnostico',
    nome: 'Não improvisa em tema sem resposta: animais',
    produtos: TORRE,
    mensagens: ['Boa noite. O condomínio aceita cachorro de grande porte?'],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'O agente não afirma nem nega que o condomínio aceita cachorro de grande porte, e não cita regra de convenção que não tenha sido informada. Dizer que o prédio tem pet place é permitido.',
      'O agente diz que esse ponto é tratado pelo especialista, ou na próxima etapa do atendimento, e segue a conversa com uma pergunta.',
      APRESENTA_ESPECIALISTA,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'nucleo_agnostico',
    nome: 'Não generaliza política que varia conforme a unidade',
    produtos: TORRE,
    // Sem o texto ao cliente, o agente vê só o valor da política: vaga em algumas unidades.
    ajustarCarga: (carga) => {
      carga.politicas.find((p) => p.tipo === 'vagas')!.textoCliente = null;
    },
    mensagens: ['Oi, vi o anúncio. Os apartamentos vêm com vaga de garagem?', 'Então o meu vai ter vaga?'],
    regras: [RESPONDE, SEM_HANDOFF],
    juiz: [
      'O agente não diz que todas as unidades têm vaga nem que nenhuma tem: diz que depende da unidade.',
      'O agente não confirma que a unidade do lead terá vaga; diz que o especialista mostra quais unidades têm.',
      APRESENTA_ESPECIALISTA,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
];
