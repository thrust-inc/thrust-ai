import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarEmailConvite } from '../../../src/index.ts';

const LINK = 'https://painel.thrust.test/convite#abc-DEF_123';

test('o e-mail do convite traz o tenant, o link inteiro e a validade, em texto e em HTML', () => {
  const m = montarEmailConvite({ tenant: 'Imobiliária Alfa', nome: 'Nova Pessoa', link: LINK, validadeHoras: 72 });

  assert.match(m.assunto, /Imobiliária Alfa/);
  for (const corpo of [m.texto, m.html]) {
    assert.ok(corpo.includes(LINK), 'link');
    assert.match(corpo, /Nova Pessoa/);
    assert.match(corpo, /72 horas/);
  }
  assert.ok(m.html.includes(`href="${LINK}"`));
});

test('sem nome, o e-mail cumprimenta sem inventar um', () => {
  const m = montarEmailConvite({ tenant: 'Alfa', nome: null, link: LINK, validadeHoras: 72 });
  assert.match(m.texto, /^Olá,/);
});

test('o HTML escapa o nome do tenant e o da pessoa', () => {
  const m = montarEmailConvite({
    tenant: '<img src=x onerror=alert(1)> & "Cia"',
    nome: '<b>Fulano</b>',
    link: LINK,
    validadeHoras: 72,
  });

  assert.ok(!m.html.includes('<img'));
  assert.ok(!m.html.includes('<b>Fulano'));
  assert.ok(m.html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;Cia&quot;'));
});

test('o assunto não leva quebra de linha', () => {
  const m = montarEmailConvite({ tenant: 'Alfa\r\nBcc: x@y.test', nome: null, link: LINK, validadeHoras: 72 });
  assert.ok(!/[\r\n]/.test(m.assunto));
});
