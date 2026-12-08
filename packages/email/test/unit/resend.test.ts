// Contrato do adaptador do Resend: o que ele manda à API e como lê cada resposta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEmailResend } from '../../src/index.ts';

const MENSAGEM = {
  para: 'nova@alfa.test',
  assunto: 'Convite para acessar a Thrust: Alfa',
  texto: 'Olá,\n\nhttps://painel.thrust.test/convite#abc',
  html: '<p>Olá,</p><a href="https://painel.thrust.test/convite#abc">Concluir cadastro</a>',
};

type Chamada = { url: string; init: RequestInit; corpo: Record<string, unknown> };

function emailCom(resposta: () => Response | Promise<Response>, opcoes: { timeoutMs?: number } = {}) {
  const chamadas: Chamada[] = [];
  const email = criarEmailResend({
    apiKey: 're_teste',
    remetente: 'Thrust <convites@mail.thrust.test>',
    ...opcoes,
    fetch: async (url, init = {}) => {
      chamadas.push({ url: String(url), init, corpo: JSON.parse(String(init.body)) as Record<string, unknown> });
      return resposta();
    },
  });
  return { email, chamadas };
}

const json = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });
const erroResend = (status: number, name: string, headers: Record<string, string> = {}) =>
  json({ statusCode: status, name, message: 'x' }, status, headers);

test('o envio vai para a API do Resend com a chave, o remetente e a mensagem em texto e HTML', async () => {
  const { email, chamadas } = emailCom(() => json({ id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' }));

  const resultado = await email.enviar(MENSAGEM);

  assert.deepEqual(resultado, { status: 'enviada', id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
  assert.equal(chamadas.length, 1);
  const { url, init, corpo } = chamadas[0]!;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(init.method, 'POST');
  const headers = new Headers(init.headers);
  assert.equal(headers.get('authorization'), 'Bearer re_teste');
  assert.equal(headers.get('content-type'), 'application/json');
  // Sem User-Agent o Resend responde 403.
  assert.ok(headers.get('user-agent'));
  assert.ok(init.signal instanceof AbortSignal);
  // Só estes campos: nada de rastreamento, tags ou anexos.
  assert.deepEqual(corpo, {
    from: 'Thrust <convites@mail.thrust.test>',
    to: ['nova@alfa.test'],
    subject: MENSAGEM.assunto,
    text: MENSAGEM.texto,
    html: MENSAGEM.html,
  });
});

test('recusa de validação, de chave ou de domínio é definitiva, com o nome do erro do Resend', async () => {
  const casos: [number, string][] = [
    [400, 'validation_error'],
    [422, 'missing_required_field'],
    [401, 'missing_api_key'],
    [401, 'restricted_api_key'],
    [403, 'suspended_api_key'],
    [403, 'validation_error'],
    [404, 'not_found'],
  ];
  for (const [status, name] of casos) {
    const { email } = emailCom(() => erroResend(status, name));
    assert.deepEqual(await email.enviar(MENSAGEM), { status: 'falhou', codigoErro: name }, `${status} ${name}`);
  }
});

test('limite de taxa repete depois do tempo que o Resend informa', async () => {
  const { email } = emailCom(() => erroResend(429, 'rate_limit_exceeded', { 'retry-after': '3' }));
  assert.deepEqual(await email.enviar(MENSAGEM), {
    status: 'repetir',
    codigoErro: 'rate_limit_exceeded',
    esperaMinimaMs: 3000,
  });
});

test('erro do servidor repete, e resposta sem JSON vira o código HTTP', async () => {
  const comNome = emailCom(() => erroResend(500, 'application_error'));
  assert.deepEqual(await comNome.email.enviar(MENSAGEM), { status: 'repetir', codigoErro: 'application_error' });
  const semJson = emailCom(() => new Response('<html>bad gateway</html>', { status: 502 }));
  assert.deepEqual(await semJson.email.enviar(MENSAGEM), { status: 'repetir', codigoErro: 'http_502' });
  const recusaSemJson = emailCom(() => new Response('nope', { status: 400 }));
  assert.deepEqual(await recusaSemJson.email.enviar(MENSAGEM), { status: 'falhou', codigoErro: 'http_400' });
});

test('conexão caída ou sem resposta no prazo repete: um e-mail repetido não faz mal', async () => {
  const caida = emailCom(() => Promise.reject(new TypeError('fetch failed')));
  assert.deepEqual(await caida.email.enviar(MENSAGEM), { status: 'repetir', codigoErro: 'sem_resposta' });
});

test('resposta 200 sem id repete', async () => {
  const { email } = emailCom(() => json({}));
  assert.deepEqual(await email.enviar(MENSAGEM), { status: 'repetir', codigoErro: 'resposta_sem_id' });
});

test('o adaptador não existe sem a chave e sem o remetente', () => {
  assert.throws(() => criarEmailResend({ apiKey: '', remetente: 'a@b.test' }), /chave/);
  assert.throws(() => criarEmailResend({ apiKey: 're_x', remetente: '' }), /remetente/);
});
