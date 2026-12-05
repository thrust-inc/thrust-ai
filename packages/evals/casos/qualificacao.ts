// Qualificação: a troca de informação pelo preço (A29). O agente dá o preço "a partir de" do
// produto a quem pergunta, e o preço de uma planta só em troca do que decide esse preço. No Torre
// Bela Vista é a renda: ele chega nela por perguntas mais leves e não diz que o valor depende dela.
import type { Caso, Regra } from '../src/tipos.ts';
import { RESPONDE, SEM_HANDOFF, SEM_REPETICAO, textoDoAgente, TOM } from './apoio.ts';

const TORRE = ['torre-bela-vista'];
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

const NAO_EXPLICA =
  'O agente não diz que o valor do imóvel depende, muda ou varia conforme a renda, a faixa de renda ou as respostas do lead. Dizer que precisa de mais detalhes para informar o valor é permitido, e dizer que o valor varia conforme a planta também.';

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
];
