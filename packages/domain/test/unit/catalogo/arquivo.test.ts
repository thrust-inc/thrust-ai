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
  // Uma tipologia por planta, área e categoria (A29, A30). O 1 dormitório de mercado livre, sem
  // unidade à venda, não é tipologia, e o 2 dormitórios de 45 m² ainda não tem preço.
  assert.deepEqual(
    c.tipologias.map((t) => [t.codigo, t.nome, t.dormitorios, t.areaM2, t.categoria, t.precoMin, t.vagas]),
    [
      ['studio_24_his2', 'Studio', 0, 24, 'HIS-2', 321929, null],
      ['studio_24_r2v', 'Studio', 0, 24, 'R2V', 400852, null],
      ['studio_30_hmp', 'Studio', 0, 30, 'HMP', 458321, null],
      ['um_dormitorio_43_hmp', '1 dormitório', 1, 43, 'HMP', 571992, null],
      ['dois_dormitorios_43_hmp', '2 dormitórios', 2, 43, 'HMP', 571992, null],
      ['dois_dormitorios_45_hmp', '2 dormitórios', 2, 45, 'HMP', null, null],
      ['dois_dormitorios_43_r2v', '2 dormitórios', 2, 43, 'R2V', 793029, 1],
    ],
  );
  assert.deepEqual(
    c.categorias.map((x) => [x.codigo, x.tetoRendaSm]),
    [
      ['R2V', null],
      ['HMP', 10],
      ['HIS-2', 6],
    ],
  );
  assert.ok(
    c.categorias.every((x) => !('precoMin' in x)),
    'o preço fica na tipologia',
  );
  // A descrição é da planta: não cita categoria nem vaga, que são de cada tipologia.
  assert.doesNotMatch(c.tipologias.map((t) => t.descricao ?? '').join(' '), /salários|mercado livre|vaga/i);
  // O preço "a partir de" do produto continua como está.
  assert.ok(c.notas.some((n) => n.titulo === 'preco_a_partir_de'));
  assert.deepEqual(c.produto.faixasRenda.at(-1), {
    codigo: 'nao_informada',
    rotuloCliente: 'prefiro não informar',
    deSm: null,
    ateSm: null,
    recusa: true,
  });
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
  assert.equal(temporada.exposicao, 'com_renda', 'fala das categorias: só depois da renda');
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
  assert.deepEqual(servidor.tipologiasFoco, ['Studio', '2 dormitórios'], 'o foco é pela planta, pelo nome');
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

test('a tipologia tem uma área só e uma categoria do produto (A29, A30)', () => {
  for (const campo of ['areaMinM2', 'areaMaxM2', 'areaPrivativaM2']) {
    const a = copia();
    a.produto.tipologias[0][campo] = 24;
    assert.throws(
      () => lerArquivoProduto(a),
      (e: unknown) => e instanceof ErroArquivoProduto && e.problemas.some((p) => p.includes(`tipologias[0].${campo}`)),
      campo,
    );
  }
  const a = copia();
  a.produto.tipologias[0].categoria = 'HIS-9';
  a.produto.categoriasUnidade[0].precoMin = 400852;
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => {
      assert.ok(e instanceof ErroArquivoProduto);
      const texto = e.problemas.join('\n');
      for (const trecho of ['tipologias[0].categoria', 'HIS-9', 'categoriasUnidade[0].precoMin']) {
        assert.ok(texto.includes(trecho), `${trecho} em:\n${texto}`);
      }
      return true;
    },
  );
});

test('o produto pode declarar o que exige do lead antes do preço da planta (A29)', () => {
  assert.deepEqual(lerArquivoProduto(TBV).produto.precoPlantaExige, [], 'sem declarar, vale a regra geral');
  const a = copia();
  a.produto.precoPlantaExige = ['formaPagamento', 'faixaRenda'];
  assert.deepEqual(lerArquivoProduto(a).produto.precoPlantaExige, ['formaPagamento', 'faixaRenda']);
  a.produto.precoPlantaExige = ['signo'];
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => e instanceof ErroArquivoProduto && e.problemas.some((p) => p.includes('precoPlantaExige')),
  );
});

test('o produto pode declarar assuntos reservados: o agente sabe, o lead não ouve', () => {
  const a = copia();
  delete a.produto.assuntosReservados;
  assert.deepEqual(lerArquivoProduto(a).produto.assuntosReservados, [], 'sem declarar, não há assunto reservado');
  a.produto.assuntosReservados = [
    { assunto: 'categorias', saber: 'Há unidades com regra própria.', dizer: 'O atendente mostra.', termos: ['HIS'] },
  ];
  assert.deepEqual(lerArquivoProduto(a).produto.assuntosReservados, a.produto.assuntosReservados);
  a.produto.assuntosReservados = [{ assunto: 'categorias', termos: 'HIS' }];
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) =>
      e instanceof ErroArquivoProduto &&
      ['saber: obrigatório', 'dizer: obrigatório', 'termos: deve ser lista'].every((x) =>
        e.problemas.some((p) => p.includes('assuntosReservados[0]') && p.includes(x)),
      ),
  );
});

test('o Torre Bela Vista reserva as categorias de unidade', () => {
  const [r] = lerArquivoProduto(TBV).produto.assuntosReservados;
  assert.ok(r, 'o Torre declara o assunto');
  for (const termo of ['mercado livre', 'faixas de renda', 'HIS', 'HMP', 'R2V']) assert.ok(r.termos.includes(termo));
  assert.doesNotMatch(r.saber + r.dizer, /\d/, 'sem números: tetos e preços continuam fora');
});

test('tipologia sem categoria, sem área e sem preço é aceita', () => {
  const a = copia();
  a.produto.tipologias = [{ codigo: 'loft', nome: 'Loft', dormitorios: 1 }];
  for (const p of a.personas) p.tipologiasFoco = [];
  const [t] = lerArquivoProduto(a).tipologias;
  assert.deepEqual([t!.areaM2, t!.categoria, t!.precoMin, t!.vagas], [null, null, null, null]);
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
  // O catálogo real e os produtos fictícios dos testes.
  for (const pasta of [new URL('../../../catalogo/', import.meta.url), new URL('../../catalogo/', import.meta.url)]) {
    const arquivos = readdirSync(pasta).filter((a) => a.endsWith('.json'));
    assert.ok(arquivos.length >= 1);
    for (const a of arquivos) lerArquivoProduto(JSON.parse(readFileSync(new URL(a, pasta), 'utf8')));
  }
});

test('um assunto tem um tema só: o tema de um fato ou objeção não repete o de uma política com outro nome', () => {
  const temas = new Set([
    ...lerArquivoProduto(TBV).notas.flatMap((n) => (n.tema ? [n.tema] : [])),
    ...lerArquivoProduto(TBV).politicas.map((p) => p.tipo as string),
  ]);
  for (const par of [['vaga'], ['uso_unidade'], ['locacao_temporada_permitida']]) {
    assert.ok(!temas.has(par[0]!), `${par[0]} virou o tema da política`);
  }
  const a = copia();
  a.produto.objecoes.push({ tema: 'vaga', respostaAprovada: 'Há unidades com vaga.' });
  a.produto.fatos.push({ id: 'x', tema: 'composicao_de_renda', texto: 'Aceita compor.' });
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => {
      assert.ok(e instanceof ErroArquivoProduto);
      assert.ok(
        e.problemas.some((p) => /tema vaga.*vagas/.test(p)),
        e.problemas.join('; '),
      );
      assert.ok(
        e.problemas.some((p) => /tema composicao_de_renda.*composicao_renda/.test(p)),
        e.problemas.join('; '),
      );
      return true;
    },
  );
});

test('o endereço da visita vem de janelaVisitas.endereco; sem ele, a carga não traz local próprio', () => {
  assert.equal(lerArquivoProduto(TBV).produto.enderecoVisita, null);
  const a = copia();
  a.produto.janelaVisitas.endereco = 'Av. Ermano Marchetti, 381, Lapa, São Paulo';
  assert.equal(lerArquivoProduto(a).produto.enderecoVisita, 'Av. Ermano Marchetti, 381, Lapa, São Paulo');
});

test('criteriosQualificacao.semImovelProprio liga a exigência de não ter imóvel próprio', () => {
  assert.equal(lerArquivoProduto(TBV).produto.criteriosQualificacao.semImovelProprio, undefined);
  const a = copia();
  a.produto.criteriosQualificacao.semImovelProprio = true;
  assert.equal(lerArquivoProduto(a).produto.criteriosQualificacao.semImovelProprio, true);
});

test('criteriosQualificacao.impeditivos: o produto diz o que não tem contorno; requisito desconhecido é recusado', () => {
  assert.deepEqual(lerArquivoProduto(TBV).produto.criteriosQualificacao.impeditivos ?? [], []);
  const a = copia();
  a.produto.criteriosQualificacao.impeditivos = ['uso', 'rendaAcimaDoTeto'];
  assert.deepEqual(lerArquivoProduto(a).produto.criteriosQualificacao.impeditivos, ['uso', 'rendaAcimaDoTeto']);
  a.produto.criteriosQualificacao.impeditivos = ['renda'];
  assert.throws(() => lerArquivoProduto(a), /impeditivos\[0\]: requisito desconhecido/);
});

test('indicação entre produtos (A37): sem o campo, o produto entra como nenhum; valor fora dos três é recusado', () => {
  const a = copia();
  delete a.produto.indicacao;
  assert.equal(lerArquivoProduto(a).produto.indicacao, 'nenhum');
  for (const valor of ['nenhum', 'mesma_incorporadora', 'todos']) {
    a.produto.indicacao = valor;
    assert.equal(lerArquivoProduto(a).produto.indicacao, valor);
  }
  a.produto.indicacao = 'parceiros';
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => e instanceof ErroArquivoProduto && e.problemas.join('\n').includes('produto.indicacao'),
  );
});

test('indicação entre produtos (A37): os produtos reais não indicam nem são indicados, e a massa de teste cobre os outros valores', () => {
  const ler = (pasta: string, nome: string) => {
    const bruto = JSON.parse(readFileSync(new URL(`${pasta}${nome}`, import.meta.url), 'utf8'));
    return { bruto, carga: lerArquivoProduto(bruto) };
  };
  // Os reais declaram o campo, para a escolha ficar escrita no arquivo.
  for (const nome of ['torre-bela-vista.json', 'joy-lapa.json']) {
    const { bruto, carga } = ler('../../../catalogo/', nome);
    assert.equal(bruto.produto.indicacao, 'nenhum', nome);
    assert.equal(carga.produto.indicacao, 'nenhum', nome);
  }
  const aurora = ler('../../catalogo/', 'ficticio-jardim-aurora.json').carga;
  const mirante = ler('../../catalogo/', 'ficticio-mirante-do-rio.json').carga;
  const bosque = ler('../../catalogo/', 'ficticio-bosque-aurora.json').carga;
  assert.equal(aurora.produto.indicacao, 'todos');
  assert.equal(mirante.produto.indicacao, 'todos');
  assert.equal(bosque.produto.indicacao, 'mesma_incorporadora');
  assert.equal(bosque.produto.status, 'ativo');
  assert.equal(bosque.tenant.nome, aurora.tenant.nome);
  assert.notEqual(bosque.tenant.nome, mirante.tenant.nome);
  // Códigos de anúncio próprios: o import não pode tomar os anúncios do Jardim Aurora.
  const doAurora = new Set(aurora.anuncios.map((x) => x.sourceId));
  assert.ok(bosque.anuncios.length > 0);
  assert.ok(bosque.anuncios.every((x) => !doAurora.has(x.sourceId)));
});

test('código de anúncio (A41): opcional no produto e na persona, e repetido entre as personas é recusado', () => {
  const a = copia();
  const semCodigo = lerArquivoProduto(a);
  assert.equal(semCodigo.produto.codigoAnuncio, null);
  assert.ok(semCodigo.personas.every((x) => x.codigoAnuncio === null));

  a.produto.codigoAnuncio = 'TORRE BELA VISTA';
  a.personas[0].codigoAnuncio = 'P1';
  a.personas[1].codigoAnuncio = 'P2';
  const c = lerArquivoProduto(a);
  assert.equal(c.produto.codigoAnuncio, 'TORRE BELA VISTA');
  assert.deepEqual(
    c.personas.slice(0, 2).map((x) => x.codigoAnuncio),
    ['P1', 'P2'],
  );
  assert.equal(c.personas.find((x) => x.padrao)!.codigoAnuncio, null, 'a persona padrão não tem anúncio próprio');

  // Caixa e espaço não distinguem um código do outro, como no parser.
  a.personas[1].codigoAnuncio = ' p1 ';
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => e instanceof ErroArquivoProduto && e.problemas.join('\n').includes('codigoAnuncio'),
  );
});

test('o Joy Lapa declara o código de anúncio do produto e das três personas que o growth usa (A41)', () => {
  const joy = lerArquivoProduto(
    JSON.parse(readFileSync(new URL('../../../catalogo/joy-lapa.json', import.meta.url), 'utf8')),
  );
  assert.equal(joy.produto.codigoAnuncio, 'JOY LAPA');
  assert.deepEqual(
    joy.personas.flatMap((x) => (x.codigoAnuncio ? [[x.codigoAnuncio, x.codigo]] : [])),
    [
      ['P1', 'casal_aluguel'],
      ['P2', 'jovem_independencia'],
      ['P3', 'tempo_trajeto'],
    ],
  );
});

test('modelo de atendimento: o campo é opcional e traz o código de uma definição', () => {
  const a = copia();
  assert.equal(lerArquivoProduto(a).produto.modeloAtendimento, null);
  a.produto.modeloAtendimento = 'mcmv';
  assert.equal(lerArquivoProduto(a).produto.modeloAtendimento, 'mcmv');
  a.produto.modeloAtendimento = 'Modelo MCMV';
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => e instanceof ErroArquivoProduto && e.problemas.join('\n').includes('produto.modeloAtendimento'),
  );
});

test('faixa de renda em reais, com a marca da que leva ao especialista', () => {
  const a = copia();
  a.produto.faixasRenda = [
    { codigo: 'ate_2500', rotuloCliente: 'Até R$ 2.500', deReais: 0, ateReais: 2500 },
    { codigo: 'acima_9000', rotuloCliente: 'Acima de R$ 9.000', deReais: 9000, levaAoEspecialista: true },
    { codigo: 'nao_informada', rotuloCliente: 'Prefiro não informar', recusa: true },
  ];
  const faixas = lerArquivoProduto(a).produto.faixasRenda;
  assert.deepEqual(faixas[0], {
    codigo: 'ate_2500',
    rotuloCliente: 'Até R$ 2.500',
    deSm: null,
    ateSm: null,
    deReais: 0,
    ateReais: 2500,
  });
  assert.deepEqual(faixas[1], {
    codigo: 'acima_9000',
    rotuloCliente: 'Acima de R$ 9.000',
    deSm: null,
    ateSm: null,
    deReais: 9000,
    ateReais: null,
    levaAoEspecialista: true,
  });
  a.produto.faixasRenda[0] = { codigo: 'x', rotuloCliente: 'X', deReais: 0, ateReais: 2500, deSm: 0 };
  a.produto.faixasRenda[1] = { codigo: 'y', rotuloCliente: 'Y', deReais: 3000, ateReais: 2500 };
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) =>
      e instanceof ErroArquivoProduto &&
      e.problemas.includes('produto.faixasRenda[0]: use salários mínimos ou reais, não os dois') &&
      e.problemas.includes('produto.faixasRenda[1]: ateReais deve ser maior que deReais'),
  );
});

test('dúvida frequente: a objeção pode trazer o rótulo do botão, a marca do convite e os limites da resposta', () => {
  const a = copia();
  a.produto.objecoes.push({
    tema: 'fgts',
    respostaAprovada: 'O FGTS pode entrar na entrada.',
    rotuloBotao: 'Usar o FGTS',
    oferecerNoConvite: true,
    naoDizer: 'Quanto o FGTS cobre',
    quandoOferecer: 'Quem trabalha com carteira assinada',
  });
  const notas = lerArquivoProduto(a).notas;
  const fgts = notas.find((n) => n.tipo === 'objecao' && n.tema === 'fgts')!;
  assert.equal(fgts.rotuloBotao, 'Usar o FGTS');
  assert.equal(fgts.oferecerNoConvite, true);
  assert.equal(fgts.naoDizer, 'Quanto o FGTS cobre');
  assert.equal(fgts.quandoOferecer, 'Quem trabalha com carteira assinada');
  const outra = notas.find((n) => n.tipo === 'objecao' && n.tema !== 'fgts')!;
  assert.deepEqual(
    [outra.rotuloBotao, outra.oferecerNoConvite, outra.naoDizer, outra.quandoOferecer],
    [null, false, null, null],
  );
});

test('dúvida frequente: o rótulo tem até 20 caracteres, e a que vai ao convite precisa de rótulo e de resposta', () => {
  const a = copia();
  a.produto.objecoes.push(
    { tema: 'longo', respostaAprovada: 'x', rotuloBotao: 'Um rótulo comprido demais', oferecerNoConvite: true },
    { tema: 'sem_rotulo', respostaAprovada: 'x', oferecerNoConvite: true },
    { tema: 'sem_resposta', rotuloBotao: 'Sem resposta', oferecerNoConvite: true },
  );
  const n = a.produto.objecoes.length;
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) =>
      e instanceof ErroArquivoProduto &&
      e.problemas.includes(
        `produto.objecoes[${n - 3}].rotuloBotao: até 20 caracteres, o limite do botão do WhatsApp`,
      ) &&
      e.problemas.includes(`produto.objecoes[${n - 2}]: a dúvida oferecida no convite precisa de rotuloBotao`) &&
      e.problemas.includes(`produto.objecoes[${n - 1}]: a dúvida oferecida no convite precisa de respostaAprovada`),
  );
});

test('ponto de referência com endereço e minutos a pé, sem distância', () => {
  const a = copia();
  a.produto.pontosReferencia = [
    { nome: 'Mercado Municipal', endereco: 'R. Herbart, 47, Lapa' },
    { nome: 'Estação Água Branca', endereco: 'Av. Santa Marina, 372', minutos: 15, modo: 'a_pe' },
  ];
  const textos = lerArquivoProduto(a)
    .notas.filter((n) => n.tema === 'localizacao' && n.tipo === 'fato')
    .map((n) => n.texto);
  assert.ok(textos.includes('Mercado Municipal, R. Herbart, 47, Lapa.'), textos.join('\n'));
  assert.ok(
    textos.includes('Estação Água Branca, Av. Santa Marina, 372, cerca de 15 minutos a pé.'),
    textos.join('\n'),
  );
});
