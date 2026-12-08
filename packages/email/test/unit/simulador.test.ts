import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEmailDesligado, criarEmailSimulador } from '../../src/index.ts';

const MENSAGEM = {
  para: 'nova@alfa.test',
  assunto: 'Convite',
  texto: 'link: http://localhost:3000/convite#abc',
  html: '<p>x</p>',
};

test('o simulador guarda o que seria enviado e avisa pelo registro, com o texto do e-mail', async () => {
  const linhas: string[] = [];
  const email = criarEmailSimulador({ registrar: (linha) => linhas.push(linha) });

  const resultado = await email.enviar(MENSAGEM);

  assert.equal(resultado.status, 'enviada');
  assert.match((resultado as { id: string }).id, /^sim\./);
  assert.deepEqual(email.enviados, [MENSAGEM]);
  assert.ok(linhas.join('\n').includes('nova@alfa.test') && linhas.join('\n').includes('/convite#abc'));
});

test('o e-mail desligado recusa o envio sem registrar o conteúdo', async () => {
  const email = criarEmailDesligado();
  assert.deepEqual(await email.enviar(MENSAGEM), { status: 'falhou', codigoErro: 'email_desligado' });
});
