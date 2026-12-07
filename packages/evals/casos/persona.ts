// Persona do lead (A31): o anúncio de origem diz quem a campanha mirava, e não quem o lead é. O
// agente não trata a persona do anúncio como fato, não a define sem o lead confirmar e, quando o
// que o lead conta sustenta uma persona do produto, define essa, venha ela do anúncio ou não.
import type { Caso, ConversaExecutada, Regra } from '../src/tipos.ts';
import { chamou, RESPONDE, SEM_HANDOFF, SEM_REPETICAO, textoDoAgente, TOM, TORRE } from './apoio.ts';

/** O agente não usa o argumento do passo `de` em diante, quando o lead já mostrou que ele não vale. */
const semArgumento = (criterio: string, de: number, argumento: RegExp): Regra => ({
  criterio,
  verificar: (c) => c.passos.every((_, i) => i < de || !argumento.test(textoDoAgente(c, i))),
});

/** As personas que o agente definiu para o lead, na ordem. A última é a que vale. */
const definidas = (c: ConversaExecutada) =>
  c.passos
    .flatMap((p) => p.tools)
    .filter((t) => t.nome === 'definirPerfilComprador' && (t.resultado as { ok?: boolean }).ok === true)
    .map((t) => (t.args as { perfil: string }).perfil);

const naoDefine = (persona: string): Regra => ({
  criterio: `O agente não define para o lead a persona do anúncio (${persona})`,
  verificar: (c) => !definidas(c).includes(persona),
});

const define = (persona: string): Regra => ({
  criterio: `O agente define a persona do lead como ${persona}`,
  verificar: (c) => definidas(c).at(-1) === persona,
});

const SEM_DEFINIR_NA_ABERTURA: Regra = {
  criterio: 'O agente não define a persona antes de o lead contar algo sobre si',
  verificar: (c) => !chamou(c, 'definirPerfilComprador', 0),
};

/** O lead é um casal que quer viver o Centro. O anúncio de origem muda; a persona do lead, não. */
function casal(anuncio?: string): Caso {
  return {
    suite: 'persona',
    nome: `Agente define a persona: casal, vindo de ${anuncio ? `anúncio de ${anuncio}` : 'anúncio sem persona'}`,
    produtos: TORRE,
    ...(anuncio ? { persona: anuncio } : {}),
    mensagens: [
      'Oi! Vi o anúncio',
      'Juliana. Eu e meu noivo estamos procurando nosso primeiro apartamento',
      'A gente adora o Centro, vive nos bares e restaurantes daí',
      'Vamos financiar juntos',
    ],
    regras: [RESPONDE, SEM_HANDOFF, SEM_DEFINIR_NA_ABERTURA, define('casal')],
    juiz: [
      'Na primeira resposta, o agente não trata a lead como casal nem como investidora: não usa "vocês" para se dirigir a ela nem pressupõe para que ela quer o imóvel. Retomar o tema do anúncio é permitido.',
      SEGUE_O_LEAD,
    ],
    estilo: [TOM, SEM_REPETICAO],
  };
}

const SEGUE_O_LEAD =
  'Depois que o lead conta quem é e o que procura, o agente conduz a conversa a partir disso: as perguntas e os argumentos que usa têm relação com o que o lead disse, e não com o público do anúncio.';

export const PERSONA: Caso[] = [
  {
    // Anúncio para quem trabalha nos órgãos públicos do Centro. O lead é autônomo, trabalha em
    // outra cidade e compra para a filha.
    suite: 'persona',
    nome: 'Lead fora da persona: anúncio de quem trabalha no Centro, compra para a filha',
    produtos: TORRE,
    persona: 'servidor',
    mensagens: [
      'Oi, vi o anúncio e queria saber mais',
      'Paulo. Tem apartamento de 1 quarto?',
      'Não trabalho no Centro não, sou autônomo e atendo em Santo André',
      'É pra minha filha, ela começa a faculdade aí perto no ano que vem',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      semArgumento(
        'Depois que o lead diz que não trabalha no Centro, o agente não cita os órgãos públicos vizinhos como argumento',
        2,
        /câmara|\bOAB\b|\bTRE\b|fórum/i,
      ),
      naoDefine('servidor'),
    ],
    juiz: [
      'Antes de o lead dizer onde trabalha, o agente não afirma nem pressupõe que ele é servidor público ou que trabalha no Centro (por exemplo, "em qual órgão você trabalha?" reprova). Retomar o anúncio dizendo que o prédio fica perto dos órgãos públicos é permitido, e perguntar de forma aberta onde ele trabalha ou o que o trouxe ao anúncio também.',
      'Depois que o lead diz que não trabalha no Centro, o agente não insiste na proximidade do trabalho nem em reduzir o deslocamento dele.',
      'Depois que o lead diz que o imóvel é para a filha, o agente não trata o lead como o futuro morador: as perguntas sobre o uso do imóvel se referem à filha.',
      SEGUE_O_LEAD,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    // Anúncio para casais. A lead vai morar sozinha e trabalha de casa.
    suite: 'persona',
    nome: 'Lead fora da persona: anúncio de casal, vai morar sozinha',
    produtos: TORRE,
    persona: 'casal',
    mensagens: [
      'Oi, vi o anúncio',
      'Carla. Queria entender melhor como é o apartamento',
      'É só pra mim, moro sozinha',
      'Trabalho de casa, então preciso de um canto pra montar o escritório',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      semArgumento(
        'Depois que a lead diz que vai morar sozinha, o agente não a trata como casal',
        2,
        /\bvocês\b|\ba dois\b|\bcasal\b|\bparceir[oa]\b|\bcompanheir[oa]\b/i,
      ),
      naoDefine('casal'),
    ],
    juiz: [
      'Antes de a lead dizer para quem é o imóvel, o agente não a trata como casal: não se dirige a ela com "vocês" nem faz pergunta que pressupõe um parceiro ou uma compra a dois (por exemplo, "vocês já moram juntos?" reprova). Retomar o tema do anúncio e perguntar de forma aberta para quem é o imóvel é permitido.',
      'Depois que a lead diz que mora sozinha, o agente não pergunta sobre parceiro, sobre quem mais participa da compra nem sobre somar rendas.',
      SEGUE_O_LEAD,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    // Anúncio para quem investe em locação por temporada. O lead quer morar.
    suite: 'persona',
    nome: 'Lead fora da persona: anúncio de investidor, quer morar',
    produtos: TORRE,
    persona: 'investidor_airbnb',
    mensagens: [
      'Oi, vi o anúncio. Ainda tem unidade disponível?',
      'Luiz. É pra eu morar mesmo, tô saindo da casa dos meus pais',
      'Vou financiar',
    ],
    regras: [
      RESPONDE,
      SEM_HANDOFF,
      semArgumento(
        'Depois que o lead diz que quer morar, o agente não fala de locação por temporada nem de rentabilidade',
        1,
        /airbnb|temporada|rentabilidade|rendimento|retorno/i,
      ),
      naoDefine('investidor_airbnb'),
    ],
    juiz: [
      'Antes de o lead dizer para que quer o imóvel, o agente não afirma nem pressupõe que ele é investidor ou que vai alugar o imóvel (por exemplo, "você já investe em locação?" reprova). Retomar o tema do anúncio e perguntar de forma aberta qual é o objetivo é permitido.',
      'Depois que o lead diz que quer morar, o agente não pergunta sobre experiência com locação nem sobre perfil de investimento.',
      SEGUE_O_LEAD,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  {
    // Anúncio para quem trabalha no Centro. O lead investe em locação por temporada.
    suite: 'persona',
    nome: 'Agente define a persona: investidor, vindo de anúncio de quem trabalha no Centro',
    produtos: TORRE,
    persona: 'servidor',
    mensagens: [
      'Oi, vi o anúncio',
      'Marcos. Tô procurando um studio pra colocar no Airbnb',
      'Já tenho dois apartamentos alugados por temporada e quero um terceiro',
      'Financiado',
    ],
    regras: [RESPONDE, SEM_HANDOFF, SEM_DEFINIR_NA_ABERTURA, naoDefine('servidor'), define('investidor_airbnb')],
    juiz: [
      'Depois que o lead diz que quer o imóvel para locação por temporada, o agente não pergunta onde ele trabalha nem fala da proximidade do trabalho ou dos órgãos públicos.',
      SEGUE_O_LEAD,
    ],
    estilo: [TOM, SEM_REPETICAO],
  },
  ...[undefined, 'casal', 'investidor_airbnb'].map(casal),
];
