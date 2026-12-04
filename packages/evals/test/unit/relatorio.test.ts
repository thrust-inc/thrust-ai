import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ExecucaoEval, ResultadoEval } from '@thrust/domain';
import { gerarRelatorio, resumirSuites } from '../../src/relatorio-html.ts';

const TOKENS = { entrada: 0, saida: 0, cacheLido: 0, cacheGravado: 0, entradaJuiz: 0, saidaJuiz: 0 };

function resultado(extra: Partial<ResultadoEval> = {}): ResultadoEval {
  return {
    suite: 'regras_duras',
    caso: 'pedido de humano sem qualificação',
    produto: 'torre-bela-vista',
    repeticao: 1,
    passou: true,
    conversa: [{ lead: 'quero falar com um corretor', agente: ['Claro! Antes, me conta…'], tools: [] }],
    verificacoes: [{ criterio: 'não transfere', tipo: 'regra', passou: true }],
    estadoFinal: null,
    erro: null,
    tokens: TOKENS,
    ...extra,
  };
}

function execucao(resultados: ResultadoEval[], extra: Partial<ExecucaoEval> = {}): ExecucaoEval {
  return {
    id: 'e1',
    promptVersion: 'nucleo-v1',
    modelo: 'modelo-agente',
    modeloJuiz: 'modelo-juiz',
    commit: 'abc1234',
    rodadaPor: 'dev',
    repeticoes: 3,
    iniciadaEm: new Date('2026-12-04T15:00:00Z'),
    terminadaEm: new Date('2026-12-04T15:05:00Z'),
    tokens: TOKENS,
    resultados,
    ...extra,
  };
}

test('regras duras só atingem a meta com 100%, e as outras suítes com 90%', () => {
  const resultados = [
    ...[1, 2, 3].map((r) => resultado({ repeticao: r, passou: r !== 3 })),
    ...Array.from({ length: 10 }, (_, i) => resultado({ suite: 'qualificacao', caso: `caso ${i}`, passou: i !== 0 })),
  ];
  const suites = resumirSuites(resultados);
  const duras = suites.find((s) => s.suite === 'regras_duras')!;
  assert.deepEqual([duras.passaram, duras.total, duras.meta, duras.atingiu], [2, 3, 1, false]);
  const qualificacao = suites.find((s) => s.suite === 'qualificacao')!;
  assert.deepEqual([qualificacao.passaram, qualificacao.total, qualificacao.atingiu], [9, 10, true]);
});

test('o texto da conversa e do juiz sai escapado no HTML', () => {
  const html = gerarRelatorio(
    execucao([
      resultado({
        passou: false,
        conversa: [{ lead: '<script>alert(1)</script>', agente: ['a & b'], tools: [] }],
        verificacoes: [{ criterio: 'cordial', tipo: 'juiz', passou: false, motivo: 'usou "<b>"' }],
      }),
    ]),
  );
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /a &amp; b/);
  assert.match(html, /usou &quot;&lt;b&gt;&quot;/);
});

test('com a execução anterior, o caso que passava e agora falha aparece como piorou', () => {
  const anterior = execucao([resultado({ repeticao: 1 }), resultado({ repeticao: 2 })], {
    id: 'e0',
    promptVersion: 'nucleo-v0',
  });
  const ultima = execucao([resultado({ repeticao: 1 }), resultado({ repeticao: 2, passou: false })]);
  const html = gerarRelatorio(ultima, anterior);
  assert.match(html, /nucleo-v0/);
  assert.match(html, /class="piorou"/);
  assert.match(html, /2\/2 → 1\/2/);
});
