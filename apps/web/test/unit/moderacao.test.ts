import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisoDaModeracao } from '../../lib/moderacao.ts';

test('imagem classificada sem nada marcado não tem aviso', () => {
  assert.equal(avisoDaModeracao({ moderada: true, moderacao: [] }), null);
});

test('imagem que não passou pela Moderation avisa que não foi verificada', () => {
  assert.deepEqual(avisoDaModeracao({ moderada: false, moderacao: [] }), {
    tom: 'neutro',
    texto: 'imagem não verificada',
  });
});

test('as categorias marcadas viram um alerta em português, sem repetir a categoria da subcategoria', () => {
  assert.deepEqual(avisoDaModeracao({ moderada: true, moderacao: ['violence', 'violence/graphic', 'sexual'] }), {
    tom: 'alerta',
    texto: 'conteúdo sensível: violência, conteúdo sexual',
  });
  // Categoria que a tela não conhece aparece como veio.
  assert.equal(
    avisoDaModeracao({ moderada: true, moderacao: ['nova/categoria'] })?.texto,
    'conteúdo sensível: nova/categoria',
  );
});
