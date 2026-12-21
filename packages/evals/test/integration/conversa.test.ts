import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { criarDb, criarPool, relogioFixo } from '@thrust/domain';
import { modeloRoteirizado } from '@thrust/agent';
import { criarCanalSimulador } from '@thrust/channel';
import { limparBanco, prepararBanco } from '../../src/banco.ts';
import { executarConversa } from '../../src/conversa.ts';

// Banco próprio deste teste, derivado do banco de testes: local e com o nome terminado em _evals.
const urlTeste = new URL(process.env.DATABASE_URL_TEST ?? '');
urlTeste.pathname = `${urlTeste.pathname}_evals`;
const URL_EVALS = urlTeste.toString();

const db = criarDb(criarPool(URL_EVALS, 3));
const canal = criarCanalSimulador();
const USO = { tokensEntrada: 100, tokensSaida: 10, tokensCacheLido: 50, tokensCacheGravado: 0 };
let relogio: ReturnType<typeof relogioFixo>;

before(() => prepararBanco(URL_EVALS));
beforeEach(async () => {
  await limparBanco(db.pool);
  relogio = relogioFixo(new Date('2026-12-04T15:00:00Z'));
});
after(() => db.fechar());

test('a resposta do agente sai pelo simulador e entra no passo, com as tools e os tokens', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Oi! Como posso te chamar?' } }], []], {
    uso: USO,
  });
  const c = await executarConversa({ db, modelo, canal, relogio }, 'torre-bela-vista', { mensagens: ['oi'] });

  assert.equal(c.passos.length, 1);
  assert.deepEqual(c.passos[0]!.agente, ['Oi! Como posso te chamar?']);
  assert.deepEqual(
    c.passos[0]!.tools.map((t) => t.nome),
    ['responder'],
  );
  assert.equal(c.passos[0]!.turno, 'ok');
  assert.equal(c.estado.conversa.status, 'ativa');
  assert.deepEqual([c.tokens.entrada, c.tokens.saida, c.tokens.cacheLido], [200, 20, 100]);
});

test('o texto do modelo fora de responder aparece no passo, sem chegar ao lead (A27)', async () => {
  const modelo = modeloRoteirizado([{ texto: 'Oi! Como posso te chamar?', chamadas: [] }], { uso: USO });
  const c = await executarConversa({ db, modelo, canal, relogio }, 'torre-bela-vista', { mensagens: ['oi'] });
  assert.deepEqual(c.passos[0]!.agente, []);
  assert.deepEqual(c.passos[0]!.foraDeResponder, ['Oi! Como posso te chamar?']);
});

test('ajustarCarga altera o produto antes do import, e o agente recebe a persona alterada', async () => {
  const modelo = modeloRoteirizado([[]], { uso: USO });
  await executarConversa({ db, modelo, canal, relogio }, 'torre-bela-vista', {
    mensagens: ['oi'],
    ajustarCarga: (carga) => {
      const padrao = carga.personas.find((p) => p.padrao)!;
      padrao.instrucoesPorPolitica.composicao_renda = 'Instrução de teste da persona.';
    },
  });
  const contexto = modelo.pedidos[0]!.entrada.at(-1)!;
  assert.ok(contexto.tipo === 'mensagem' && contexto.texto.includes('Instrução de teste da persona.'));
});

test('quando o Controle trata a mensagem sozinho, como na confirmação do opt-out, o passo registra o aviso', async () => {
  const modelo = modeloRoteirizado(
    [
      [{ nome: 'responder', argumentos: { texto: 'Oi! Tudo bem?' } }],
      [],
      [{ nome: 'encerrarConversa', argumentos: { motivo: 'opt_out' } }],
      [],
    ],
    { uso: USO },
  );
  const c = await executarConversa({ db, modelo, canal, relogio }, 'torre-bela-vista', {
    mensagens: ['oi', 'não quero mais receber mensagens de vocês', 'sim'],
  });

  assert.equal(c.passos.length, 3);
  assert.match(c.passos[1]!.agente.join(' '), /^\[aviso automático\]/);
  assert.match(c.passos[2]!.turno ?? '', /pulado pelo Controle/);
  assert.match(c.passos[2]!.agente.join(' '), /^\[aviso automático\]/);
  assert.equal(c.estado.conversa.optOut, true);
  assert.equal(modelo.pedidos.length, 4, 'o modelo não roda no turno da confirmação');
});

test('o caso pode escolher a persona do anúncio de origem', async () => {
  const modelo = modeloRoteirizado([[]], { uso: USO });
  await executarConversa({ db, modelo, canal, relogio }, 'torre-bela-vista', {
    mensagens: ['oi'],
    persona: 'investidor_airbnb',
  });
  const { rows } = await db.pool.query(
    `SELECT p.codigo FROM "AnunciosMeta" a JOIN "PerfisComprador" p ON p.id = a."perfilCompradorId"`,
  );
  assert.deepEqual(rows, [{ codigo: 'investidor_airbnb' }]);
});

test('antes: o estado inicial passa pelo caminho real, com o modelo roteirizado, e fica fora dos passos', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Oi de novo!' } }], []], { uso: USO });
  const c = await executarConversa({ db, modelo, canal, relogio }, 'torre-bela-vista', {
    antes: [
      {
        lead: 'Quero um studio pra investir, pago à vista',
        chamadas: [
          { nome: 'registrarQualificacao', argumentos: { finalidade: 'investir', formaPagamento: 'a_vista' } },
          { nome: 'marcarQualificado', argumentos: { interesse: 'real', sinais: ['recursos', 'prazo'] } },
          { nome: 'obterJanelaVisitas', argumentos: {} },
          {
            nome: 'agendarVisita',
            argumentos: (janela) => ({
              horario: (janela as { dias: { horarios: string[] }[] }).dias[0]!.horarios[0]!,
              nomeCompleto: 'Rafael Pereira da Silva',
            }),
          },
          { nome: 'responder', argumentos: { texto: 'Visita marcada.' } },
        ],
      },
    ],
    mensagens: ['oi'],
  });
  assert.equal(c.antes.length, 1);
  assert.deepEqual(c.antes[0]!.agente, ['Visita marcada.']);
  assert.deepEqual(
    c.passos.map((p) => p.agente),
    [['Oi de novo!']],
  );
  assert.equal(c.estado.qualificacoes[0]!.marcado, true);
  assert.deepEqual(
    c.estado.visitas.map((v) => v.status),
    ['agendada'],
  );
  // O agente real recebe a conversa anterior no histórico; os tokens do roteiro não contam.
  assert.ok(JSON.stringify(modelo.pedidos[0]!.entrada).includes('Visita marcada.'));
  assert.equal(c.tokens.entrada, 200, 'duas idas do agente real');
});

test('antes: tool do roteiro que falha interrompe o caso', async () => {
  const modelo = modeloRoteirizado([[]], { uso: USO });
  await assert.rejects(
    executarConversa({ db, modelo, canal, relogio }, 'torre-bela-vista', {
      antes: [{ lead: 'oi', chamadas: [{ nome: 'marcarQualificado', argumentos: { interesse: 'real', sinais: [] } }] }],
      mensagens: ['oi'],
    }),
    /estado inicial/,
  );
});

test('tambem: o caso importa outros produtos, e a indicação segue a regra do produto de origem (A37)', async () => {
  const buscar = () => modeloRoteirizado([[{ nome: 'buscarProdutos', argumentos: {} }], []], { uso: USO });
  const caso = { mensagens: ['tem outras opções?'], tambem: ['joy-lapa'] };

  // Os produtos reais não indicam nem são indicados: a busca não devolve o outro, e o lead é marcado.
  let c = await executarConversa({ db, modelo: buscar(), canal, relogio }, 'torre-bela-vista', caso);
  let busca = c.passos[0]!.tools[0]!.resultado as { codigo?: string; produtos?: { nome: string }[] };
  assert.equal(busca.codigo, 'indicacao_nao_permitida');
  assert.deepEqual(c.estado.notificacoes, ['indicacao_pendente']);

  // ajustarCarga vale para todos os produtos do caso.
  await limparBanco(db.pool);
  c = await executarConversa({ db, modelo: buscar(), canal, relogio }, 'torre-bela-vista', {
    ...caso,
    ajustarCarga: (carga) => {
      carga.produto.indicacao = 'todos';
    },
  });
  busca = c.passos[0]!.tools[0]!.resultado as typeof busca;
  assert.deepEqual(
    busca.produtos?.map((p) => p.nome),
    ['Joy Lapa'],
  );
  assert.deepEqual(c.estado.notificacoes, []);
});

test('o produto com modelo de atendimento roda conduzido: as respostas e o motivo da passagem entram no estado', async () => {
  const modelo = modeloRoteirizado(
    [
      [{ nome: 'registrarResposta', argumentos: { objetivo: 'moradia', valor: 'propria' } }],
      [
        {
          nome: 'transferirParaHumano',
          argumentos: {
            motivo: 'imovel_proprio',
            mensagem: 'Vou te transferir para um especialista aqui mesmo na conversa.',
          },
        },
      ],
      [],
    ],
    { uso: USO },
  );
  const c = await executarConversa({ db, modelo, canal, relogio }, 'joy-lapa', {
    mensagens: ['Oi, moro em casa própria'],
  });
  assert.deepEqual(c.estado.respostas, { moradia: 'propria' });
  assert.deepEqual(c.estado.passagens, ['imovel_proprio']);
  assert.equal(c.estado.conversa.status, 'com_humano');
  assert.deepEqual(c.passos[0]!.agente, ['Vou te transferir para um especialista aqui mesmo na conversa.']);
});
