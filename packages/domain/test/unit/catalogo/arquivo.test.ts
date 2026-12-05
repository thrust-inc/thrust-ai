import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { lerArquivoProduto, ErroArquivoProduto } from '../../../src/index.ts';

const TBV = JSON.parse(readFileSync(new URL('../../../catalogo/torre-bela-vista.json', import.meta.url), 'utf8'));
const copia = () => structuredClone(TBV);

test('o arquivo do Torre Bela Vista vira a carga do produto', () => {
  const c = lerArquivoProduto(TBV);
  assert.equal(c.tenant.nome, 'AAM');
  assert.equal(c.produto.codigo, 'torre_bela_vista');
  assert.equal(c.produto.status, 'ativo');
  assert.equal(c.produto.estagioObra, 'pronto');
  assert.equal(c.produto.endereco, 'Rua Maria Paula, 184');
  assert.deepEqual(c.produto.regioesAtendidas, ['Centro']);
  assert.deepEqual(
    c.tipologias.map((t) => [t.codigo, t.dormitorios, t.precoMin]),
    [
      ['studio', 0, 321929],
      ['um_dormitorio', 1, 571992],
      ['dois_dormitorios', 2, 571992],
    ],
  );
  // A área não fica mais na tipologia (A30): ela está nas linhas da tabela de preços.
  assert.ok(c.tipologias.every((t) => !('areaMinM2' in t) && !('areaMaxM2' in t)));
  assert.deepEqual(
    c.categorias.map((x) => [x.codigo, x.tetoRendaSm, x.precoMin]),
    [
      ['R2V', null, 400852],
      ['HMP', 10, 458321],
      ['HIS-2', 6, 321929],
    ],
  );
  assert.deepEqual(c.produto.faixasRenda.at(-1), {
    codigo: 'nao_informada',
    rotuloCliente: 'prefiro não informar',
    deSm: null,
    ateSm: null,
    recusa: true,
  });
});

test('tabela de preços vira linhas, com planta, categoria, área e preço a partir de (A29)', () => {
  const c = lerArquivoProduto(TBV);
  assert.deepEqual(
    c.precos.map((l) => [l.tipologia, l.categoria, l.areaM2, l.precoMin, l.vagas]),
    [
      ['studio', 'HIS-2', 24, 321929, null],
      ['studio', 'HMP', 30, 458321, null],
      ['um_dormitorio', 'HMP', 43, 571992, null],
      ['dois_dormitorios', 'HMP', 43, 571992, null],
      ['dois_dormitorios', 'HMP', 45, null, null],
      ['studio', 'R2V', 24, 400852, null],
      ['dois_dormitorios', 'R2V', 43, 793029, 1],
    ],
  );
  // Só o que está à venda: o 1 dormitório de mercado livre, sem unidade, fica fora.
  assert.ok(!c.precos.some((l) => l.tipologia === 'um_dormitorio' && l.categoria === 'R2V'));
  // A tabela em prosa saiu, e o preço "a partir de" do produto continua.
  assert.ok(!c.notas.some((n) => n.titulo === 'tabela_precos'));
  assert.ok(c.notas.some((n) => n.titulo === 'preco_a_partir_de'));
});

test('linha sem preço é aceita: a unidade existe, e o preço o especialista confirma (A30)', () => {
  const a = copia();
  a.produto.tabelaPrecos = [{ tipologia: 'studio', categoria: 'HMP', areaM2: 30 }];
  assert.deepEqual(lerArquivoProduto(a).precos, [
    { tipologia: 'studio', categoria: 'HMP', areaM2: 30, precoMin: null, vagas: null },
  ]);
});

test('a área saiu da tipologia: areaMinM2, areaMaxM2 e areaPrivativaM2 são recusados (A30)', () => {
  for (const campo of ['areaMinM2', 'areaMaxM2', 'areaPrivativaM2']) {
    const a = copia();
    a.produto.tipologias[0][campo] = 24;
    assert.throws(
      () => lerArquivoProduto(a),
      (e: unknown) => e instanceof ErroArquivoProduto && e.problemas.some((p) => p.includes(`tipologias[0].${campo}`)),
      campo,
    );
  }
});

test('produto sem tabela de preços é aceito, sem linhas', () => {
  const a = copia();
  delete a.produto.tabelaPrecos;
  assert.deepEqual(lerArquivoProduto(a).precos, []);
});

test('linha de preço com planta ou categoria desconhecida, sem área ou repetida é recusada', () => {
  const a = copia();
  a.produto.tabelaPrecos = [
    { tipologia: 'cobertura', categoria: 'HMP', areaM2: 90, precoMin: 1 },
    { tipologia: 'studio', categoria: 'HIS-9', areaM2: 24, precoMin: 1 },
    { tipologia: 'studio', categoria: 'HMP', precoMin: 1 },
    { tipologia: 'studio', categoria: 'R2V', areaM2: 24, precoMin: 400852 },
    { tipologia: 'studio', categoria: 'R2V', areaM2: 24, precoMin: 410000 },
  ];
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => {
      assert.ok(e instanceof ErroArquivoProduto);
      const texto = e.problemas.join('\n');
      for (const trecho of [
        'tabelaPrecos[0].tipologia',
        'tabelaPrecos[1].categoria',
        'tabelaPrecos[2].areaM2',
        'tabelaPrecos[4]: linha repetida',
      ]) {
        assert.ok(texto.includes(trecho), `${trecho} em:\n${texto}`);
      }
      return true;
    },
  );
});

test('critérios de qualificação ficam estruturados, com o condicional lido do texto', () => {
  assert.deepEqual(lerArquivoProduto(TBV).produto.criteriosQualificacao, {
    obrigatorios: ['objetivo', 'formaPagamento'],
    condicionais: [{ campo: 'faixaRenda', quando: { campo: 'formaPagamento', valor: 'financiado' } }],
  });
});

test('políticas viram linhas por tipo, com o valor sem os campos de controle', () => {
  const politicas = lerArquivoProduto(TBV).politicas;
  assert.deepEqual(politicas.map((p) => p.tipo).sort(), [
    'composicao_renda',
    'locacao_temporada',
    'usos_permitidos',
    'vagas',
  ]);
  const temporada = politicas.find((p) => p.tipo === 'locacao_temporada')!;
  assert.deepEqual(temporada.valor, { permitida: true, categorias: ['R2V'] });
  assert.equal(temporada.exposicao, 'proativo');
  assert.ok(!('status' in temporada), 'o catálogo não tem status: item preenchido vale');
  const composicao = politicas.find((p) => p.tipo === 'composicao_renda')!;
  assert.deepEqual(composicao.valor, { aceita: true, maximoPessoas: 3 });
  assert.match(composicao.textoCliente!, /compor renda.*até 3 pessoas/);
  const a = copia();
  a.produto.politicas.vagas = { disponibilidade: null };
  const vagas = lerArquivoProduto(a).politicas.find((p) => p.tipo === 'vagas')!;
  assert.deepEqual(vagas.valor, { disponibilidade: null }, 'política sem resposta');
  assert.equal(vagas.textoCliente, null);
  assert.equal(vagas.exposicao, 'reativo', 'sem exposição no arquivo, a política é reativa');
});

test('permuta não é política do catálogo', () => {
  const a = copia();
  a.produto.politicas.permuta = { aceita: false };
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) =>
      e instanceof ErroArquivoProduto && e.problemas.includes('produto.politicas.permuta: política desconhecida'),
  );
});

test('personas: as 4 com trilha e a padrão, com as instruções por política indexadas pelo tipo', () => {
  const personas = lerArquivoProduto(TBV).personas;
  assert.deepEqual(
    personas.map((p) => [p.codigo, p.padrao]),
    [
      ['servidor', false],
      ['casal', false],
      ['investidor_airbnb', false],
      ['viajante', false],
      ['padrao', true],
    ],
  );
  const servidor = personas[0]!;
  assert.equal(servidor.emojisMaximo, 1);
  assert.deepEqual(servidor.tipologiasFoco, ['studio', 'dois_dormitorios']);
  assert.match(servidor.instrucoesPorPolitica.vagas!, /^nunca ofereça/);
  const investidor = personas[2]!;
  assert.match(investidor.instrucoesPorPolitica.locacao_temporada!, /argumento principal/);
  assert.match(investidor.instrucoesPorPolitica.geral!, /operar temporada/, 'instrução sem tipo vai para geral');
  assert.equal(personas[4]!.regraRenda, 'sempre');
});

test('janela de visitas vira uma linha por dia, com domingo = 0', () => {
  const janelas = lerArquivoProduto(TBV).janelas;
  assert.deepEqual(
    janelas.map((j) => j.diaSemana),
    [1, 2, 3, 4, 5, 6, 0],
  );
  assert.deepEqual(janelas[0], { diaSemana: 1, horaInicio: '08:00', horaFim: '20:00', duracaoSlotMin: 60 });
});

test('notas: fatos, objeções, pontos de referência, lazer e local da visita', () => {
  const a = copia();
  a.produto.pontosReferencia = [{ nome: 'Metrô Anhangabaú', distanciaM: 550, modo: 'a_pe' }];
  const notas = lerArquivoProduto(a).notas;
  const por = (tipo: string) => notas.filter((n) => n.tipo === tipo);
  assert.equal(por('objecao').length, 10);

  const portaria = notas.find((n) => n.titulo === 'portaria_24h')!;
  assert.equal(portaria.tipo, 'fato');
  assert.match(
    portaria.texto,
    /não.*confirmação.*próxima etapa do atendimento/is,
    'sem confirmação, o agente não afirma portaria 24h',
  );

  const seguranca = por('objecao').find((n) => n.tema === 'seguranca')!;
  assert.match(seguranca.perguntaAntes!, /chegada e a saída/);

  const metro = notas.find((n) => n.titulo === 'Metrô Anhangabaú')!;
  assert.deepEqual([metro.tema, metro.texto], ['localizacao', 'Metrô Anhangabaú, a 550 m a pé.']);

  const visita = notas.find((n) => n.tema === 'visita')!;
  assert.match(visita.texto, /no próprio empreendimento.*20 minutos/);

  assert.ok(notas.some((n) => n.tema === 'lazer' && /piscina coberta/.test(n.texto)));
  assert.ok(!notas.some((n) => /mini mercado/i.test(n.texto)), 'o mini mercado saiu da lista oficial');

  const preco = notas.find((n) => n.titulo === 'preco_a_partir_de')!;
  assert.equal(preco.texto, 'A partir de R$\u00a0321.929,00.');
  a.produto.precoAPartirDe.valor = null;
  assert.ok(!lerArquivoProduto(a).notas.some((n) => n.titulo === 'preco_a_partir_de'), 'preço sem valor não vira nota');
});

test('Torre Bela Vista: metrôs com distância e tempo a pé', () => {
  const metros = lerArquivoProduto(TBV)
    .notas.filter((n) => n.tema === 'localizacao')
    .map((n) => n.texto);
  assert.deepEqual(metros, [
    'Metrô Anhangabaú, a 550 m a pé, cerca de 7 minutos.',
    'Metrô Sé, a 700 m a pé, cerca de 9 minutos.',
    'Metrô Japão-Liberdade, a 750 m a pé, cerca de 10 minutos.',
  ]);
});

test('ponto de referência com o tempo de deslocamento', () => {
  const a = copia();
  a.produto.pontosReferencia = [
    { nome: 'Metrô Sé', distanciaM: 700, minutos: 9, modo: 'a_pe' },
    { nome: 'Fórum', minutos: 5 },
  ];
  const textos = lerArquivoProduto(a)
    .notas.filter((n) => n.tema === 'localizacao')
    .map((n) => n.texto);
  assert.deepEqual(textos, ['Metrô Sé, a 700 m a pé, cerca de 9 minutos.', 'Fórum, cerca de 5 minutos.']);
});

test('objeção com tema e resposta em branco é gravada sem resposta, para o agente não improvisar', () => {
  const a = copia();
  a.produto.objecoes.push({ tema: 'acessibilidade', perguntaAntes: null, respostaAprovada: null });
  const n = lerArquivoProduto(a).notas.find((x) => x.tipo === 'objecao' && x.tema === 'acessibilidade')!;
  assert.equal(n.texto, '');
});

test('o formato não tem mais status, pendências nem fatosUsados', () => {
  const a = copia();
  a.produto.fatos[0].status = 'validado';
  a.produto.politicas.vagas.status = 'validado';
  a.produto.categoriasUnidade[0].statusUsos = 'validado';
  a.produto.pendencias = ['preço'];
  a.produto.objecoes[0].fatosUsados = ['regiao_revitalizacao'];
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => {
      assert.ok(e instanceof ErroArquivoProduto);
      const texto = e.problemas.join('\n');
      for (const trecho of [
        'fatos[0].status',
        'vagas.status',
        'categoriasUnidade[0].statusUsos',
        'pendencias',
        'fatosUsados',
      ]) {
        assert.ok(texto.includes(trecho), trecho);
      }
      return true;
    },
  );
});

test('anúncios da lista apontam para a persona pelo código; sem persona, usam a padrão', () => {
  const a = copia();
  a.anuncios.lista = [
    { sourceId: '1201', nome: 'servidor_c03', persona: 'servidor', gancho: 'a 5 minutos do Fórum' },
    { sourceId: '1202', nome: 'generico' },
  ];
  assert.deepEqual(lerArquivoProduto(a).anuncios, [
    {
      sourceId: '1201',
      nome: 'servidor_c03',
      persona: 'servidor',
      gancho: 'a 5 minutos do Fórum',
      textoAnuncio: null,
      cta: null,
    },
    { sourceId: '1202', nome: 'generico', persona: null, gancho: null, textoAnuncio: null, cta: null },
  ]);
});

test('arquivo inconsistente é recusado com todos os problemas de uma vez', () => {
  const a = copia();
  delete a.produto.codigo;
  a.personas[0].tipologiasFoco.push('cobertura');
  a.personas[1].categoriasElegiveis.push('HIS-9');
  a.produto.faixasRenda[0].deSm = undefined;
  a.produto.criteriosQualificacao.obrigatorios.push('signo');
  a.anuncios.lista = [{ sourceId: '1', persona: 'astronauta' }];
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => {
      assert.ok(e instanceof ErroArquivoProduto);
      const texto = e.problemas.join('\n');
      for (const trecho of ['produto.codigo', 'cobertura', 'HIS-9', 'faixasRenda[0]', 'signo', 'astronauta']) {
        assert.ok(texto.includes(trecho), trecho);
      }
      return true;
    },
  );
});

test('todos os arquivos do catálogo são válidos', () => {
  const pasta = new URL('../../../catalogo/', import.meta.url);
  const arquivos = readdirSync(pasta).filter((a) => a.endsWith('.json'));
  assert.ok(arquivos.length >= 3);
  for (const a of arquivos) lerArquivoProduto(JSON.parse(readFileSync(new URL(a, pasta), 'utf8')));
});
