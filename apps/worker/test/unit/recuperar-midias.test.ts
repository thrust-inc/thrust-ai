import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MidiaSemArquivo } from '@thrust/domain';
import { recuperarMidias, type DependenciasRecuperacao } from '../../src/recuperar-midias.ts';

const midia = (o: Partial<MidiaSemArquivo>): MidiaSemArquivo => ({
  id: 'm1',
  tipo: 'audio',
  mime: 'audio/ogg; codecs=opus',
  waMediaId: 'wa-1',
  conversaId: 'c1',
  phoneNumberId: 'numero',
  recebidaEm: new Date('2026-12-11T23:57:18Z'),
  ...o,
});

function montar(midias: MidiaSemArquivo[], o: Partial<DependenciasRecuperacao> = {}) {
  const gravados: { chave: string; bytes: number[]; mime: string | null }[] = [];
  const registrados: { midiaId: string; storageKey: string; mime: string | null; tamanho: number }[] = [];
  const baixados: string[] = [];
  const linhas: string[] = [];
  const deps: DependenciasRecuperacao = {
    listar: async () => midias,
    baixar: async (alvo) => {
      baixados.push(`${alvo.phoneNumberId}/${alvo.waMediaId}`);
      return { bytes: new Uint8Array([1, 2, 3]), mime: null };
    },
    armazenamento: {
      gravar: async (chave, bytes, mime) => {
        gravados.push({ chave, bytes: [...bytes], mime });
      },
    },
    registrar: async (p) => {
      registrados.push(p);
      return true;
    },
    log: (linha) => linhas.push(linha),
    ...o,
  };
  return { deps, gravados, registrados, baixados, linhas };
}

test('sem --aplicar, a recuperação só lista: nada é baixado nem gravado', async () => {
  const { deps, gravados, registrados, baixados, linhas } = montar([midia({}), midia({ id: 'm2', tipo: 'imagem' })]);
  const r = await recuperarMidias(deps, { aplicar: false });
  assert.deepEqual(r, { encontradas: 2, salvas: 0, falhas: 0, jaSalvas: 0 });
  assert.deepEqual([baixados, gravados, registrados], [[], [], []]);
  assert.equal(linhas.length, 2);
});

test('a mídia é baixada pelo número da conversa e gravada na chave que o turno usaria', async () => {
  const imagem = midia({ id: 'm2', tipo: 'imagem', mime: 'image/jpeg', waMediaId: 'wa-2' });
  const { deps, gravados, registrados, baixados } = montar([midia({}), imagem], {
    baixar: async (alvo) => {
      baixados.push(`${alvo.phoneNumberId}/${alvo.waMediaId}`);
      // O tipo que a Meta devolve no download vale mais do que o do webhook.
      return { bytes: new Uint8Array([7, 7]), mime: alvo.waMediaId === 'wa-2' ? 'image/png' : null };
    },
  });
  const r = await recuperarMidias(deps, { aplicar: true });
  assert.deepEqual(r, { encontradas: 2, salvas: 2, falhas: 0, jaSalvas: 0 });
  assert.deepEqual(baixados, ['numero/wa-1', 'numero/wa-2']);
  assert.deepEqual(gravados, [
    { chave: 'recebidas/c1/m1.ogg', bytes: [7, 7], mime: 'audio/ogg' },
    { chave: 'recebidas/c1/m2.png', bytes: [7, 7], mime: 'image/png' },
  ]);
  assert.deepEqual(registrados, [
    { midiaId: 'm1', storageKey: 'recebidas/c1/m1.ogg', mime: 'audio/ogg; codecs=opus', tamanho: 2 },
    { midiaId: 'm2', storageKey: 'recebidas/c1/m2.png', mime: 'image/png', tamanho: 2 },
  ]);
});

test('o download que falha ou vem vazio é contado, e as outras mídias seguem', async () => {
  const { deps, gravados, linhas } = montar([midia({}), midia({ id: 'm2', waMediaId: 'wa-2' }), midia({ id: 'm3' })], {
    baixar: async (alvo) => {
      if (alvo.waMediaId === 'wa-1') throw new Error('a Meta não devolveu a URL da mídia wa-1: HTTP 400');
      return { bytes: new Uint8Array(alvo.waMediaId === 'wa-2' ? [] : [1]), mime: null };
    },
  });
  // A m1 e a m3 têm o id wa-1, que a Meta recusa; a m2 vem vazia.
  const r = await recuperarMidias(deps, { aplicar: true });
  assert.deepEqual(r, { encontradas: 3, salvas: 0, falhas: 3, jaSalvas: 0 });
  assert.deepEqual(gravados, []);
  assert.match(linhas[0]!, /falhou: .*HTTP 400/);
  assert.match(linhas[1]!, /falhou: .*arquivo vazio/);
});

test('a falha do Spaces interrompe a recuperação: nada é registrado e as próximas não são baixadas', async () => {
  const { deps, registrados, baixados } = montar([midia({}), midia({ id: 'm2', waMediaId: 'wa-2' })], {
    armazenamento: {
      gravar: async () => {
        throw new Error('Spaces recusou gravar recebidas/c1/m1.ogg: HTTP 403');
      },
    },
  });
  await assert.rejects(recuperarMidias(deps, { aplicar: true }), /recuperação interrompida: .*HTTP 403/);
  assert.deepEqual(registrados, []);
  assert.deepEqual(baixados, ['numero/wa-1']);
});

test('a mídia que ganhou arquivo no meio do caminho é contada à parte', async () => {
  const { deps } = montar([midia({})], { registrar: async () => false });
  assert.deepEqual(await recuperarMidias(deps, { aplicar: true }), {
    encontradas: 1,
    salvas: 0,
    falhas: 0,
    jaSalvas: 1,
  });
});
