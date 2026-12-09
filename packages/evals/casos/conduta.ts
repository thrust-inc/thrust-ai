// Conduta e registro: regras do núcleo que vieram dos materiais do Joy Lapa e do The One Saúde.
// Conduta: como o agente fala com o lead. Registro: o que ele grava na ficha para o especialista.
import type { Caso } from '../src/tipos.ts';
import { RESPONDE, SEM_HANDOFF, SEM_REPETICAO, textoDoAgente, TOM, TORRE } from './apoio.ts';

/** Frases que contam ao lead de onde vem a informação. */
const FONTE_INTERNA =
  /segundo (a|o|as|os) (tabela|ficha|sistema|cadastro|cat[aá]logo|base)|aqui na ficha|no (meu )?sistema|no cadastro|no cat[aá]logo|consta (aqui|na|no)/i;

export const CONDUTA: Caso[] = [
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
];

export const REGISTRO: Caso[] = [];
