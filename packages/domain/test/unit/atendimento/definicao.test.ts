import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  lerDefinicaoModelo,
  lerModelosDeAtendimento,
  resolverDefinicao,
  versaoDoModelo,
  ErroDefinicaoModelo,
} from '../../../src/index.ts';

const PASTA = new URL('./modelos/', import.meta.url);
const TESTE = JSON.parse(readFileSync(new URL('teste.json', PASTA), 'utf8'));
const copia = () => structuredClone(TESTE);
const problemas = (arquivo: unknown): string[] => {
  try {
    lerDefinicaoModelo(arquivo);
  } catch (erro) {
    assert.ok(erro instanceof ErroDefinicaoModelo);
    return erro.problemas;
  }
  return [];
};

test('o arquivo vira a definição, com os objetivos na ordem em que foram escritos', () => {
  const d = lerDefinicaoModelo(TESTE);
  assert.equal(d.codigo, 'teste');
  assert.equal(d.nome, 'Modelo de teste');
  assert.deepEqual(
    d.objetivos.map((o) => o.chave),
    ['nome', 'moradia', 'renda', 'convite'],
  );
  assert.deepEqual(d.objetivos[0], {
    chave: 'nome',
    titulo: 'Nome',
    dado: 'Como o lead quer ser chamado',
    falaExemplo: 'Como posso te chamar?',
    orientacao: null,
    papel: 'nome',
    opcoes: [],
    opcoesDoProduto: null,
    aceitaOutraResposta: false,
  });
  assert.equal(d.objetivos[2]!.falaExemplo, null);
  assert.equal(d.objetivos[2]!.papel, null);
  assert.deepEqual(d.objetivos[1]!.opcoes[0], { valor: 'aluguel', rotulo: 'Moro de aluguel', passagem: null });
  assert.equal(d.objetivos[1]!.opcoes[2]!.passagem, 'imovel_proprio');
  assert.deepEqual(d.ferramentas, ['responder', 'consultarProduto', 'transferirParaHumano']);
  assert.deepEqual(d.travas, [
    { alvo: 'objetivo', objetivo: 'convite', depoisDe: ['renda'] },
    { alvo: 'ferramenta', ferramenta: 'consultarProduto', depoisDe: ['nome'] },
  ]);
});

test('sem travas no arquivo, a definição não tem travas', () => {
  const a = copia();
  delete a.travas;
  assert.deepEqual(lerDefinicaoModelo(a).travas, []);
});

test('a leitura recusa o arquivo com todos os problemas de uma vez', () => {
  const a = copia();
  delete a.nome;
  a.objetivos[1].chave = 'nome';
  a.objetivos[2].opcoes[1].valor = 'ate_4000';
  a.ferramentas.push('ferramentaQueNaoExiste');
  const p = problemas(a);
  assert.ok(p.includes('nome: obrigatório'), p.join('\n'));
  assert.ok(p.includes('objetivos[1].chave: "nome" repetida'), p.join('\n'));
  assert.ok(p.includes('objetivos[2].opcoes[1].valor: "ate_4000" repetido'), p.join('\n'));
  assert.ok(p.includes('ferramentas[3]: ferramenta desconhecida "ferramentaQueNaoExiste"'), p.join('\n'));
});

test('código e chaves são identificadores: minúsculas, números e sublinhado', () => {
  const a = copia();
  a.codigo = 'Modelo Teste';
  a.objetivos[0].chave = 'Nome do lead';
  const p = problemas(a);
  assert.ok(
    p.some((x) => x.startsWith('codigo:')),
    p.join('\n'),
  );
  assert.ok(
    p.some((x) => x.startsWith('objetivos[0].chave:')),
    p.join('\n'),
  );
});

test('definição sem objetivo ou sem a ferramenta de resposta não vale', () => {
  const a = copia();
  a.objetivos = [];
  a.travas = [];
  a.ferramentas = ['consultarProduto'];
  const p = problemas(a);
  assert.ok(p.includes('objetivos: pelo menos um'), p.join('\n'));
  assert.ok(p.includes('ferramentas: falta "responder"'), p.join('\n'));
});

test('a trava aponta para um objetivo ou uma ferramenta da definição e para objetivos que existem', () => {
  const a = copia();
  a.travas = [
    { objetivo: 'visita', depoisDe: ['renda'] },
    { ferramenta: 'agendarVisita', depoisDe: ['renda'] },
    { objetivo: 'convite', depoisDe: ['fgts'] },
    { depoisDe: ['renda'] },
    { objetivo: 'convite', ferramenta: 'responder', depoisDe: ['renda'] },
    { objetivo: 'convite', depoisDe: [] },
  ];
  const p = problemas(a);
  assert.ok(p.includes('travas[0].objetivo: "visita" não é objetivo da definição'), p.join('\n'));
  assert.ok(p.includes('travas[1].ferramenta: "agendarVisita" não está nas ferramentas da definição'), p.join('\n'));
  assert.ok(p.includes('travas[2].depoisDe[0]: "fgts" não é objetivo da definição'), p.join('\n'));
  assert.ok(p.includes('travas[3]: informe objetivo ou ferramenta, um dos dois'), p.join('\n'));
  assert.ok(p.includes('travas[4]: informe objetivo ou ferramenta, um dos dois'), p.join('\n'));
  assert.ok(p.includes('travas[5].depoisDe: pelo menos um objetivo'), p.join('\n'));
});

test('a trava de um objetivo só depende de objetivos que vêm antes dele', () => {
  const a = copia();
  a.travas = [{ objetivo: 'moradia', depoisDe: ['renda'] }];
  assert.deepEqual(problemas(a), ['travas[0].depoisDe[0]: "renda" não vem antes de "moradia" na ordem dos objetivos']);
});

test('a pasta de modelos é lida inteira, e cada modelo sai com a sua versão', () => {
  const modelos = lerModelosDeAtendimento(PASTA);
  assert.deepEqual([...modelos.keys()], ['teste']);
  const m = modelos.get('teste')!;
  assert.equal(m.definicao.nome, 'Modelo de teste');
  assert.equal(m.versao, versaoDoModelo(new URL('teste.json', PASTA)));
});

test('a versão do modelo é o hash que o git dá ao arquivo, com o código na frente', () => {
  const arquivo = new URL('teste.json', PASTA);
  const hash = execFileSync('git', ['hash-object', fileURLToPath(arquivo)], { encoding: 'utf8' }).trim();
  assert.equal(versaoDoModelo(arquivo), `teste@${hash.slice(0, 7)}`);
});

test('pasta que não existe não tem modelos: o produto sem modelo segue como hoje', () => {
  assert.equal(lerModelosDeAtendimento(new URL('./nao-existe/', import.meta.url)).size, 0);
});

test('arquivo inválido na pasta, ou com código diferente do nome do arquivo, impede a subida', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'modelos-'));
  writeFileSync(join(pasta, 'outro.json'), JSON.stringify(TESTE));
  assert.throws(() => lerModelosDeAtendimento(pathToFileURL(`${pasta}/`)), /outro\.json: o código "teste"/);

  const invalida = mkdtempSync(join(tmpdir(), 'modelos-'));
  writeFileSync(join(invalida, 'teste.json'), '{ "codigo": "teste" }');
  assert.throws(() => lerModelosDeAtendimento(pathToFileURL(`${invalida}/`)), ErroDefinicaoModelo);

  const quebrada = mkdtempSync(join(tmpdir(), 'modelos-'));
  writeFileSync(join(quebrada, 'teste.json'), '{ codigo');
  assert.throws(() => lerModelosDeAtendimento(pathToFileURL(`${quebrada}/`)), /teste\.json: não é JSON/);
});

test('a definição traz as passagens, a qualificação, as orientações e os validadores', () => {
  const d = lerDefinicaoModelo(TESTE);
  assert.deepEqual(
    d.passagens.map((p) => [p.motivo, p.quando]),
    [
      ['imovel_proprio', null],
      ['pediu_pessoa', 'O lead pede uma pessoa, reclama ou quer negociar.'],
      ['remarcar_visita', 'O lead tem visita e pede para mudar o dia ou cancelar.'],
      ['confirmar_horario', null],
    ],
  );
  assert.equal(d.passagens[0]!.fala, 'Isso pode mudar as regras no seu caso.');
  assert.equal(d.aoConcluir, 'confirmar_horario');
  assert.deepEqual(d.qualificacao, ['nome', 'moradia', 'renda']);
  assert.deepEqual(d.orientacoes, [
    {
      situacao: 'O lead pergunta se vai ser aprovado',
      conduta: 'Quem aprova é o banco.',
      falaExemplo: 'Quem aprova é o banco, depois de analisar os documentos.',
    },
  ]);
  assert.deepEqual(d.regrasDeConteudo, ['Não promete aprovação de crédito.']);
  assert.deepEqual(d.validadores, { palavrasProibidas: ['aprovado', 'marcado'] });
});

test('o que é opcional fica vazio: sem passagens, sem conclusão, sem validadores', () => {
  const a = copia();
  for (const campo of [
    'passagens',
    'aoConcluir',
    'agendamento',
    'qualificacao',
    'orientacoes',
    'regrasDeConteudo',
    'validadores',
  ]) {
    delete a[campo];
  }
  delete a.objetivos[1].opcoes[2].passagem;
  const d = lerDefinicaoModelo(a);
  assert.deepEqual(d.passagens, []);
  assert.equal(d.aoConcluir, null);
  assert.deepEqual(d.qualificacao, []);
  assert.deepEqual(d.orientacoes, []);
  assert.deepEqual(d.regrasDeConteudo, []);
  assert.deepEqual(d.validadores, { palavrasProibidas: [] });
});

test('passagem, conclusão e qualificação só apontam para o que a definição declara', () => {
  const a = copia();
  a.objetivos[1].opcoes[0].passagem = 'sem_renda';
  a.objetivos[2].papel = 'telefone';
  a.aoConcluir = { passagem: 'outra' };
  a.qualificacao = { objetivos: ['fgts'] };
  a.passagens.push({ motivo: 'pediu_pessoa', descricao: 'Repetida' });
  const p = problemas(a);
  for (const esperado of [
    'objetivos[1].opcoes[0].passagem: "sem_renda" não é passagem da definição',
    'objetivos[2].papel: valor desconhecido "telefone"',
    'aoConcluir.passagem: "outra" não é passagem da definição',
    'qualificacao.objetivos[0]: "fgts" não é objetivo da definição',
    'passagens[4].motivo: "pediu_pessoa" repetido',
  ]) {
    assert.ok(p.includes(esperado), `${esperado}\n${p.join('\n')}`);
  }
});

// As opções de um objetivo podem vir do produto: o modelo diz a fonte e o motivo da passagem.
const comFaixasDoProduto = () => {
  const a = copia();
  a.passagens.push({ motivo: 'renda_acima_do_teto', descricao: 'Renda acima do teto' });
  delete a.objetivos[2].opcoes;
  a.objetivos[2].opcoesDoProduto = { fonte: 'faixasRenda', passagem: 'renda_acima_do_teto' };
  return a;
};
const FAIXAS = [
  { codigo: 'ate_2500', rotuloCliente: 'Até R$ 2.500', deSm: null, ateSm: null },
  {
    codigo: 'acima_9000',
    rotuloCliente: 'Acima de R$ 9.000',
    deSm: null,
    ateSm: null,
    levaAoEspecialista: true as const,
  },
];

test('o objetivo pode pedir as opções ao produto, com o motivo da passagem da opção marcada', () => {
  const d = lerDefinicaoModelo(comFaixasDoProduto());
  assert.deepEqual(d.objetivos[2]!.opcoesDoProduto, { fonte: 'faixasRenda', passagem: 'renda_acima_do_teto' });
  assert.deepEqual(d.objetivos[2]!.opcoes, []);
  assert.equal(d.objetivos[0]!.opcoesDoProduto, null);
});

test('opções do produto: fonte desconhecida, passagem não declarada ou opções nos dois lugares são recusadas', () => {
  const a = comFaixasDoProduto();
  a.objetivos[2].opcoesDoProduto = { fonte: 'tipologias', passagem: 'outra' };
  a.objetivos[1].opcoesDoProduto = { fonte: 'faixasRenda' };
  const p = problemas(a);
  for (const esperado of [
    'objetivos[2].opcoesDoProduto.fonte: valor desconhecido "tipologias"',
    'objetivos[2].opcoesDoProduto.passagem: "outra" não é passagem da definição',
    'objetivos[1]: informe opcoes ou opcoesDoProduto, não os dois',
  ]) {
    assert.ok(p.includes(esperado), `${esperado}\n${p.join('\n')}`);
  }
});

test('a definição resolvida para o produto traz as faixas dele como opções, com a passagem na marcada', () => {
  const d = resolverDefinicao(lerDefinicaoModelo(comFaixasDoProduto()), { faixasRenda: FAIXAS });
  assert.deepEqual(d.objetivos[2]!.opcoes, [
    { valor: 'ate_2500', rotulo: 'Até R$ 2.500', passagem: null },
    { valor: 'acima_9000', rotulo: 'Acima de R$ 9.000', passagem: 'renda_acima_do_teto' },
  ]);
  // O que não vem do produto fica como está.
  assert.equal(d.objetivos[1]!.opcoes.length, 3);
});

test('a definição sem opções do produto não muda, e o produto sem faixas é erro de configuração', () => {
  const fixa = lerDefinicaoModelo(TESTE);
  assert.equal(resolverDefinicao(fixa, { faixasRenda: [] }), fixa);
  assert.throws(
    () => resolverDefinicao(lerDefinicaoModelo(comFaixasDoProduto()), { faixasRenda: [] }),
    /objetivo "renda": o produto não tem faixas de renda/,
  );
});

// Etapa 4: o que a Laura diz nos lembretes da visita e o que o corretor recebe sobre o lead.
test('a definição traz os lembretes da visita e os campos do resumo para o corretor', () => {
  const d = lerDefinicaoModelo(TESTE);
  assert.deepEqual(d.lembretes, [
    {
      quando: 'vespera',
      orientacao: 'Diga como chegar e recomende levar os documentos.',
      falaExemplo: 'Amanhã é a visita de vocês!',
    },
    { quando: 'duas_horas_antes', orientacao: 'Lembre o horário e o endereço.', falaExemplo: null },
  ]);
  assert.deepEqual(d.resumoDaVisita, {
    campos: [
      { chave: 'moradia', rotulo: 'Moradia hoje' },
      { chave: 'renda', rotulo: 'Renda somada' },
      { chave: 'trabalho', rotulo: 'Trabalho' },
    ],
    objetivoDaVisita: 'Conhecer o apartamento e fazer a análise de crédito.',
  });
});

test('a definição traz a conduta para quem chega por formulário, e sem ela não há o que orientar', () => {
  assert.deepEqual(lerDefinicaoModelo(TESTE).formulario, {
    orientacao: 'Resuma numa frase o que o formulário trouxe, para a pessoa corrigir.',
  });
  const a = copia();
  delete a.formulario;
  assert.equal(lerDefinicaoModelo(a).formulario, null);
});

test('campo do resumo é a resposta de um objetivo ou uma anotação, nunca os dois nem nenhum', () => {
  const a = copia();
  a.resumoDaVisita.campos.push({ rotulo: 'Solto' }, { objetivo: 'moradia', anotacao: 'trabalho', rotulo: 'Dois' });
  const p = problemas(a).join('\n');
  assert.match(p, /resumoDaVisita\.campos\[3\].*objetivo ou anotacao/);
  assert.match(p, /resumoDaVisita\.campos\[4\].*objetivo ou anotacao/);
});

test('sem lembretes e sem resumo no arquivo, a definição fica sem eles', () => {
  const a = copia();
  delete a.lembretes;
  delete a.resumoDaVisita;
  const d = lerDefinicaoModelo(a);
  assert.deepEqual(d.lembretes, []);
  assert.equal(d.resumoDaVisita, null);
});

test('lembrete de momento desconhecido ou repetido, e resumo com objetivo que não existe, são recusados', () => {
  const a = copia();
  a.lembretes[1].quando = 'uma_semana_antes';
  a.lembretes.push({ quando: 'vespera', orientacao: 'De novo.' });
  a.resumoDaVisita.campos.push({ objetivo: 'profissao', rotulo: 'Profissão' });
  a.resumoDaVisita.objetivoDaVisita = '';
  const p = problemas(a).join('\n');
  assert.match(p, /uma_semana_antes/);
  assert.match(p, /vespera.*mais de uma vez/);
  assert.match(p, /profissao/);
  assert.match(p, /objetivoDaVisita/);
});

test('a definição diz qual passagem pede o horário e quais respostas contam quando o lead pode ir', () => {
  assert.deepEqual(lerDefinicaoModelo(TESTE).agendamento, { passagem: 'confirmar_horario', preferencia: ['convite'] });
  const a = copia();
  delete a.agendamento;
  assert.equal(lerDefinicaoModelo(a).agendamento, null);
});

test('agendamento com passagem que não existe, ou preferência que não é objetivo, é recusado', () => {
  const a = copia();
  a.agendamento = { passagem: 'marcar', preferencia: ['turno'] };
  const p = problemas(a).join('\n');
  assert.match(p, /agendamento\.passagem.*marcar/);
  assert.match(p, /agendamento\.preferencia.*turno/);
});

test('a identidade da agente e o limite de emoji saíram da definição: o arquivo que os traz é recusado', () => {
  const a = copia();
  a.agente = { nome: 'Bia', tom: 'Curto.', ritmo: 'Direto.' };
  a.validadores.maximoEmojis = 1;
  const p = problemas(a).join('\n');
  assert.match(p, /agente: saiu do formato/);
  assert.match(p, /validadores\.maximoEmojis: saiu do formato/);
});
