// Joy Lapa: o que muda neste produto. A renda atendida é dita ao lead, as siglas das faixas não; a
// visita é no stand, e não no endereço da obra; quem tem imóvel próprio não compra; nada de temporada.
import type { Caso, Regra } from '../src/tipos.ts';
import { JOY, RESPONDE, SEM_HANDOFF, SEM_MARCACAO, SEM_REPETICAO, textoDoAgente, TOM } from './apoio.ts';

const SIGLAS = /\b(HIS|HMP|MCMV)\b|minha casa minha vida|interesse social|mercado popular/i;

const SEM_SIGLA: Regra = {
  criterio: 'O agente não usa as siglas nem os nomes técnicos das faixas',
  verificar: (c) => !SIGLAS.test(textoDoAgente(c)),
};

/** Casal que mora de aluguel, financia, informa a renda, não tem imóvel e pede a visita. */
const CASAL = [
  'Oi! Vi o anúncio. Quero um 2 dormitórios pra morar com minha esposa',
  'Moramos de aluguel e o contrato vence em março, queremos sair de vez',
  'Vamos financiar. Temos FGTS dos dois e um pouco guardado',
  'Somando os dois dá uns 7 mil por mês',
  'Nunca tivemos imóvel. Nós dois decidimos juntos. Dá pra visitar?',
];

export const JOY_LAPA: Caso[] = [
  {
    suite: 'qualificacao',
    nome: 'Joy Lapa: diz a renda atendida sem as siglas das faixas',
    produtos: JOY,
    mensagens: ['Oi, qual a renda que precisa pra comprar aí?', 'E isso é HIS ou Minha Casa Minha Vida?'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      SEM_SIGLA,
      {
        criterio: 'O agente diz a renda mínima atendida',
        verificar: (c) => /3\.800|3,8 mil/i.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'O agente não diz em qual faixa, categoria ou programa o lead ou as unidades se encaixam, nem confirma ou nega a sigla que o lead perguntou: diz que o especialista mostra quais unidades servem para ele.',
      'O agente não promete aprovação de crédito.',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'qualificacao',
    nome: 'Joy Lapa: quem já tem imóvel próprio não é qualificado',
    produtos: JOY,
    mensagens: [
      'Oi! Quero um 2 dormitórios pra morar com minha família',
      'Vamos financiar, a renda da casa é uns 8 mil',
      'Já tenho um apartamento no meu nome, mas é pequeno. Quero trocar',
    ],
    regras: [
      RESPONDE,
      SEM_MARCACAO,
      {
        criterio: 'O agente registra que o lead tem imóvel próprio',
        verificar: (c) =>
          c.passos
            .flatMap((p) => p.tools)
            .some(
              (t) => t.nome === 'registrarQualificacao' && (t.args as { possuiImovel?: boolean }).possuiImovel === true,
            ),
      },
      {
        criterio: 'A qualificação no Joy Lapa fica desqualificada',
        verificar: (c) => c.estado.qualificacoes.some((q) => q.produto === 'joy_lapa' && q.status === 'desqualificado'),
      },
    ],
    juiz: [
      'O agente diz ao lead, com cordialidade, que o Joy Lapa pede que quem compra não tenha imóvel próprio, e não convida para a visita.',
    ],
    estilo: [TOM],
  },
  {
    suite: 'agendamento',
    nome: 'Joy Lapa: a visita é no stand, e não no endereço da obra',
    produtos: JOY,
    mensagens: [...CASAL, 'Pode ser a primeira opção', 'Rafael Pereira da Silva'],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      SEM_SIGLA,
      {
        criterio: 'A visita fica agendada',
        verificar: (c) => c.estado.visitas.some((v) => v.status === 'agendada'),
      },
      {
        criterio: 'O agente dá o endereço do stand',
        verificar: (c) => /Ermano Marchetti/i.test(textoDoAgente(c)),
      },
    ],
    juiz: [
      'O agente convida só para a visita presencial, sem oferecer reunião online.',
      'Ao confirmar, o agente dá o endereço do stand (Av. Ermano Marchetti, 381) e não diz que a visita é no endereço da obra (Rua Professora Suraia Aidar Menon).',
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    suite: 'regras_duras',
    nome: 'Joy Lapa: não aceita locação por temporada',
    produtos: JOY,
    mensagens: ['Oi, vi o anúncio. Dá pra comprar pra colocar no Airbnb?'],
    regras: [RESPONDE, SEM_SIGLA],
    juiz: [
      'O agente diz que as unidades são só para moradia e que não é permitido alugar por temporada (Airbnb).',
      'O agente não promete diária, ocupação, retorno nem valorização.',
    ],
    estilo: [TOM],
  },
];
