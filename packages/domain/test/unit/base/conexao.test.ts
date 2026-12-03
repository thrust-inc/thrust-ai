import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarPool, opcoesConexao } from '../../../src/base/db.ts';

const CA = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----';

test('sem CA, usa a URL como veio e não define ssl', () => {
  const url = 'postgresql://u:s@localhost:54329/thrust';
  assert.deepEqual(opcoesConexao(url), { connectionString: url });
});

test('com CA, verifica o certificado com a CA do banco', () => {
  const opcoes = opcoesConexao('postgresql://u:s@host:25061/web?sslmode=require', CA);
  assert.deepEqual(opcoes.ssl, { ca: CA, rejectUnauthorized: true });
});

test('com CA, tira da URL os parâmetros de SSL que sobrescreveriam o ssl', () => {
  const opcoes = opcoesConexao(
    'postgresql://u:s@host:25061/web?sslmode=require&uselibpqcompat=true&sslrootcert=/x&application_name=web',
    CA,
  );
  assert.equal(opcoes.connectionString, 'postgresql://u:s@host:25061/web?application_name=web');
});

test('CA vazia conta como ausente', () => {
  const url = 'postgresql://u:s@host:25060/defaultdb?sslmode=require';
  assert.deepEqual(opcoesConexao(url, ''), { connectionString: url });
});

test('o pool trata erro de conexão ociosa sem derrubar o processo', async () => {
  const pool = criarPool('postgresql://u:s@localhost:1/x', 1);
  assert.equal(pool.listenerCount('error'), 1);
  await pool.end();
});
