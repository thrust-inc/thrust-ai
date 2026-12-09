import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  avaliarCompatibilidade,
  salarioMinimoEm,
  type DadosParaCompatibilidade,
  type ProdutoParaCompatibilidade,
} from '../../../src/index.ts';

const SM = 1621;

// Como o Torre Bela Vista: objetivo e forma de pagamento; faixa de renda só quando financiado.
const TBV: ProdutoParaCompatibilidade = {
  criterios: {
    obrigatorios: ['objetivo', 'formaPagamento'],
    condicionais: [{ campo: 'faixaRenda', quando: { campo: 'formaPagamento', valor: 'financiado' } }],
  },
  rendaMinima: null,
  financiamentosAceitos: [],
  regioesAtendidas: ['Centro'],
  prazoMaximoMeses: null,
  tipologias: [
    { codigo: 'studio', rendaMinima: null },
    { codigo: 'dois_dormitorios', rendaMinima: null },
  ],
  categorias: [
    { codigo: 'R2V', tetoRendaSm: null, usosPermitidos: ['moradia', 'locacao_tradicional', 'locacao_temporada'] },
    { codigo: 'HMP', tetoRendaSm: 10, usosPermitidos: ['moradia', 'locacao_tradicional'] },
    { codigo: 'HIS-2', tetoRendaSm: 6, usosPermitidos: ['moradia', 'locacao_tradicional'] },
  ],
};

// Produto com todos os critérios: renda mínima no produto e na tipologia, região, prazo e financiamento.
const COMPLETO: ProdutoParaCompatibilidade = {
  criterios: {
    obrigatorios: ['objetivo', 'formaPagamento', 'faixaRenda', 'regiao', 'prazo'],
    condicionais: [{ campo: 'financiamento', quando: { campo: 'formaPagamento', valor: 'financiado' } }],
  },
  rendaMinima: 5000,
  financiamentosAceitos: ['SBPE', 'MCMV'],
  regioesAtendidas: ['Zona Sul', 'Centro'],
  prazoMaximoMeses: 6,
  tipologias: [
    { codigo: 'studio', rendaMinima: 6000 },
    { codigo: 'cobertura', rendaMinima: 30000 },
  ],
  categorias: [{ codigo: 'MERC', tetoRendaSm: null, usosPermitidos: ['moradia', 'locacao_tradicional'] }],
};

const VAZIO: DadosParaCompatibilidade = {
  finalidade: null,
  formaPagamento: null,
  renda: null,
  usoPretendido: null,
  regioes: [],
  prazoMeses: null,
  financiamento: null,
  possuiImovel: null,
};
const lead = (d: Partial<DadosParaCompatibilidade>) => ({ ...VAZIO, ...d });
const faixa = (minSm: number, maxSm: number | null) => ({ minSm, maxSm });
const COMPLETO_OK = lead({
  finalidade: 'morar',
  formaPagamento: 'financiado',
  renda: faixa(6, 10),
  regioes: ['zona sul'],
  prazoMeses: 3,
  financiamento: 'sbpe',
});

type Caso = [
  nome: string,
  produto: ProdutoParaCompatibilidade,
  dados: DadosParaCompatibilidade,
  esperado: { resultado: string; faltando?: string[]; requisito?: string | null },
];

const CASOS: Caso[] = [
  // Campos exigidos pelos critérios do produto
  [
    'nada informado: faltam os obrigatórios',
    TBV,
    VAZIO,
    { resultado: 'incompleto', faltando: ['objetivo', 'formaPagamento'] },
  ],
  [
    'à vista não exige faixa de renda',
    TBV,
    lead({ finalidade: 'morar', formaPagamento: 'a_vista' }),
    { resultado: 'compativel' },
  ],
  [
    'financiado exige faixa de renda (condicional)',
    TBV,
    lead({ finalidade: 'morar', formaPagamento: 'financiado' }),
    { resultado: 'incompleto', faltando: ['faixaRenda'] },
  ],
  [
    '"prefiro não informar" não reprova',
    TBV,
    lead({ finalidade: 'morar', formaPagamento: 'financiado', renda: 'recusada' }),
    { resultado: 'compativel' },
  ],
  [
    'a definir conta como resposta',
    TBV,
    lead({ finalidade: 'investir', formaPagamento: 'a_definir' }),
    { resultado: 'compativel' },
  ],
  ['tudo atendido', COMPLETO, COMPLETO_OK, { resultado: 'compativel' }],
  [
    'falta o financiamento só porque é financiado',
    COMPLETO,
    { ...COMPLETO_OK, financiamento: null },
    { resultado: 'incompleto', faltando: ['financiamento'] },
  ],

  // Renda
  [
    'faixa acima de todos os tetos de um produto só social',
    { ...TBV, categorias: TBV.categorias.slice(1) },
    lead({ finalidade: 'morar', formaPagamento: 'financiado', renda: faixa(10, null) }),
    { resultado: 'incompativel', requisito: 'renda' },
  ],
  [
    'renda abaixo da renda mínima do produto',
    COMPLETO,
    { ...COMPLETO_OK, renda: faixa(0, 3) },
    { resultado: 'incompativel', requisito: 'renda' },
  ],
  [
    'a renda mínima é comparada com o topo da faixa: até 4 SM (R$ 6.484) passa',
    COMPLETO,
    { ...COMPLETO_OK, renda: faixa(3, 4) },
    { resultado: 'compativel' },
  ],
  [
    'renda que não alcança nenhuma tipologia',
    { ...COMPLETO, rendaMinima: null, tipologias: [{ codigo: 'cobertura', rendaMinima: 30000 }] },
    { ...COMPLETO_OK, renda: faixa(6, 10) },
    { resultado: 'incompativel', requisito: 'renda' },
  ],
  [
    'à vista, a renda mínima não se aplica, mas o teto da categoria sim',
    { ...TBV, rendaMinima: 50000, categorias: TBV.categorias.slice(1) },
    lead({ finalidade: 'morar', formaPagamento: 'a_vista', renda: faixa(0, 6) }),
    { resultado: 'compativel' },
  ],
  [
    'renda recusada não é comparada com a renda mínima',
    COMPLETO,
    { ...COMPLETO_OK, renda: 'recusada' },
    { resultado: 'compativel' },
  ],

  // Uso, região, prazo e financiamento
  [
    'uso que nenhuma categoria permite',
    { ...TBV, categorias: TBV.categorias.slice(1) },
    lead({ finalidade: 'investir', formaPagamento: 'a_vista', usoPretendido: 'locacao_temporada' }),
    { resultado: 'incompativel', requisito: 'uso' },
  ],
  [
    'região fora das atendidas',
    COMPLETO,
    { ...COMPLETO_OK, regioes: ['Zona Leste'] },
    { resultado: 'incompativel', requisito: 'regiao' },
  ],
  [
    'uma das regiões do lead basta, sem acento nem caixa',
    COMPLETO,
    { ...COMPLETO_OK, regioes: ['Zona Leste', 'CENTRO'] },
    { resultado: 'compativel' },
  ],
  [
    'prazo além do limite',
    COMPLETO,
    { ...COMPLETO_OK, prazoMeses: 12 },
    { resultado: 'incompativel', requisito: 'prazo' },
  ],
  [
    'financiamento não aceito',
    COMPLETO,
    { ...COMPLETO_OK, financiamento: 'consórcio' },
    { resultado: 'incompativel', requisito: 'financiamento' },
  ],
  [
    'um requisito que não bate vence campos que faltam',
    COMPLETO,
    lead({ regioes: ['Zona Norte'] }),
    { resultado: 'incompativel', requisito: 'regiao' },
  ],
  [
    'requisito não exigido pelo produto também reprova quando o dado contradiz',
    TBV,
    lead({ finalidade: 'morar', formaPagamento: 'a_vista', regioes: ['Zona Norte'] }),
    { resultado: 'incompativel', requisito: 'regiao' },
  ],
];

test('compatibilidade da qualificação, em tabela de casos (B9, A21)', () => {
  for (const [nome, produto, dados, esperado] of CASOS) {
    const r = avaliarCompatibilidade(dados, produto, SM);
    assert.equal(r.resultado, esperado.resultado, nome);
    if (esperado.faltando) assert.deepEqual(r.camposFaltando, esperado.faltando, nome);
    assert.equal(r.requisitoNaoAtendido, esperado.requisito ?? null, nome);
  }
});

test('devolve o enquadramento e as tipologias que a renda alcança', () => {
  const r = avaliarCompatibilidade({ ...COMPLETO_OK, renda: faixa(6, 10) }, COMPLETO, SM);
  assert.deepEqual(r.tipologiasCompativeis, ['studio']);
  assert.deepEqual(r.enquadramento, { categoriasElegiveis: ['MERC'], aConfirmar: false });

  const recusada = avaliarCompatibilidade(
    lead({ finalidade: 'morar', formaPagamento: 'financiado', renda: 'recusada' }),
    TBV,
    SM,
  );
  assert.equal(recusada.enquadramento.aConfirmar, true);
  assert.deepEqual(recusada.tipologiasCompativeis, ['studio', 'dois_dormitorios']);
});

test('o salário mínimo vem da tabela pela data', () => {
  assert.equal(salarioMinimoEm(new Date('2026-06-01T12:00:00Z')), 1621);
  assert.equal(salarioMinimoEm(new Date('2025-06-01T12:00:00Z')), 1518);
});

// Como o Joy Lapa: o programa exige que a família não tenha imóvel próprio.
const SEM_IMOVEL: ProdutoParaCompatibilidade = { ...TBV, criterios: { ...TBV.criterios, semImovelProprio: true } };
const MORAR_A_VISTA = { finalidade: 'morar', formaPagamento: 'a_vista' } as const;

test('produto que exige não ter imóvel: quem tem reprova, e a pergunta é obrigatória', () => {
  const tem = avaliarCompatibilidade(lead({ ...MORAR_A_VISTA, possuiImovel: true }), SEM_IMOVEL, SM);
  assert.equal(tem.resultado, 'incompativel');
  assert.equal(tem.requisitoNaoAtendido, 'imovelProprio');

  const naoDisse = avaliarCompatibilidade(lead(MORAR_A_VISTA), SEM_IMOVEL, SM);
  assert.equal(naoDisse.resultado, 'incompleto');
  assert.deepEqual(naoDisse.camposFaltando, ['imovelProprio']);

  const naoTem = avaliarCompatibilidade(lead({ ...MORAR_A_VISTA, possuiImovel: false }), SEM_IMOVEL, SM);
  assert.equal(naoTem.resultado, 'compativel');
});

test('produto sem a exigência: ter imóvel não reprova nem é perguntado', () => {
  const r = avaliarCompatibilidade(lead({ ...MORAR_A_VISTA, possuiImovel: true }), TBV, SM);
  assert.equal(r.resultado, 'compativel');
  assert.deepEqual(r.camposFaltando, []);
});
