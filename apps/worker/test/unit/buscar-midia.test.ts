import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MidiaSemArquivo } from '@thrust/domain';
import { buscarMidia, type DependenciasBusca } from '../../src/buscar-midia.ts';

const MIDIA: MidiaSemArquivo = {
  id: 'm1',
  tipo: 'audio',
  mime: 'audio/ogg; codecs=opus',
  waMediaId: 'wa-1',
  conversaId: 'c1',
  phoneNumberId: 'numero',
  recebidaEm: new Date('2026-12-14T21:58:45Z'),
};

function montar(o: Partial<DependenciasBusca> = {}) {
  const gravados: { chave: string; bytes: number[]; mime: string | null }[] = [];
  const registrados: { midiaId: string; storageKey: string; mime: string | null; tamanho: number }[] = [];
  const baixados: string[] = [];
  const falhas: string[] = [];
  const deps: DependenciasBusca = {
    obter: async () => MIDIA,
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
    registrarFalha: async (midiaId) => {
      falhas.push(midiaId);
    },
    ...o,
  };
  return { deps, gravados, registrados, baixados, falhas };
}

test('sem pedido de busca, ou com o arquivo já guardado, nada é baixado', async () => {
  const { deps, baixados, falhas } = montar({ obter: async () => null });
  assert.equal(await buscarMidia(deps, 'm1', { ultimaTentativa: false }), 'nada');
  assert.deepEqual([baixados, falhas], [[], []]);
});

test('a mídia é baixada pelo número da conversa e gravada na chave que o turno usaria', async () => {
  const { deps, gravados, registrados, baixados } = montar();
  assert.equal(await buscarMidia(deps, 'm1', { ultimaTentativa: false }), 'salva');
  assert.deepEqual(baixados, ['numero/wa-1']);
  assert.deepEqual(gravados, [{ chave: 'recebidas/c1/m1.ogg', bytes: [1, 2, 3], mime: 'audio/ogg' }]);
  assert.deepEqual(registrados, [
    { midiaId: 'm1', storageKey: 'recebidas/c1/m1.ogg', mime: 'audio/ogg; codecs=opus', tamanho: 3 },
  ]);
});

test('o tipo que a Meta devolve no download vale mais do que o do webhook', async () => {
  const { deps, gravados } = montar({
    obter: async () => ({ ...MIDIA, tipo: 'imagem', mime: 'image/jpeg' }),
    baixar: async () => ({ bytes: new Uint8Array([9]), mime: 'image/png' }),
  });
  await buscarMidia(deps, 'm1', { ultimaTentativa: false });
  assert.deepEqual(
    gravados.map((g) => [g.chave, g.mime]),
    [['recebidas/c1/m1.png', 'image/png']],
  );
});

test('a mídia que ganhou o arquivo por outro caminho no meio da busca conta como já salva', async () => {
  const { deps } = montar({ registrar: async () => false });
  assert.equal(await buscarMidia(deps, 'm1', { ultimaTentativa: false }), 'ja_salva');
});

test('a falha antes da última tentativa lança, para o Graphile repetir, sem marcar a falha', async () => {
  const { deps, falhas } = montar({
    baixar: async () => {
      throw new Error('HTTP 500');
    },
  });
  await assert.rejects(buscarMidia(deps, 'm1', { ultimaTentativa: false }), /HTTP 500/);
  assert.deepEqual(falhas, []);
});

test('na última tentativa, download recusado, arquivo vazio ou Spaces fora marcam a falha', async () => {
  const casos: Partial<DependenciasBusca>[] = [
    {
      baixar: async () => {
        throw new Error('HTTP 404');
      },
    },
    { baixar: async () => ({ bytes: new Uint8Array(), mime: null }) },
    {
      armazenamento: {
        gravar: async () => {
          throw new Error('Spaces fora');
        },
      },
    },
  ];
  for (const caso of casos) {
    const { deps, falhas, registrados } = montar(caso);
    assert.equal(await buscarMidia(deps, 'm1', { ultimaTentativa: true }), 'falhou');
    assert.deepEqual([falhas, registrados], [['m1'], []]);
  }
});

test('sem o Spaces configurado, a busca falha de vez, sem baixar', async () => {
  const { deps, falhas, baixados } = montar({ armazenamento: null });
  assert.equal(await buscarMidia(deps, 'm1', { ultimaTentativa: false }), 'falhou');
  assert.deepEqual([falhas, baixados], [['m1'], []]);
});
