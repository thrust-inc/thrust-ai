// Contrato do adaptador da WhatsApp Cloud API: o que ele lê do webhook e o que ele manda à Graph API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EventoCanal } from '@thrust/domain';
import { criarCanalWhatsapp } from '../../src/index.ts';
import * as p from './whatsapp-payloads.ts';

const DATA = new Date(1796731200 * 1000);
const DE = { telefone: p.TELEFONE, bsuid: p.BSUID, nomePerfil: 'Marina Souza' };
const BASE = { phoneNumberId: p.PHONE_NUMBER_ID, dataWhatsapp: DATA, de: DE };
// O payload passa por EventosEntrada (JSON) antes de ser lido.
const peloBanco = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;

type Chamada = { url: string; init: RequestInit; corpo: Record<string, unknown> | null };

function canalCom(resposta: (c: Chamada) => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const canal = criarCanalWhatsapp({
    token: 'token-de-teste',
    fetch: async (url, init = {}) => {
      const corpo = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      const chamada = { url: String(url), init, corpo };
      chamadas.push(chamada);
      return resposta(chamada);
    },
  });
  return { canal, chamadas };
}

const ler = (payload: unknown): EventoCanal[] => canalCom(() => new Response()).canal.lerEventos(peloBanco(payload));
const json = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });
const aceita = () => json({ messaging_product: 'whatsapp', messages: [{ id: 'wamid.NOVA' }] });
const erroMeta = (code: number, status: number) =>
  json(
    { error: { message: 'x', type: 'OAuthException', code, error_data: { details: 'y' }, fbtrace_id: 'f' } },
    status,
  );

const ENVIO = {
  mensagemId: '0193a1b2-0000-7000-8000-000000000001',
  phoneNumberId: p.PHONE_NUMBER_ID,
  destino: { telefone: p.TELEFONE, bsuid: p.BSUID },
};

// --- Leitura ---

test('texto vira um evento de mensagem, com telefone, BSUID e nome do perfil', () => {
  assert.deepEqual(ler(p.texto), [
    { tipo: 'mensagem', ...BASE, waMessageId: 'wamid.TEXTO', texto: 'Oi, vi o anúncio' },
  ]);
});

test('o referral do anúncio vem com o id do anúncio, o ctwa_clid, o título e o corpo', () => {
  const [e] = ler(p.textoDeAnuncio);
  assert.equal(e?.tipo, 'mensagem');
  assert.deepEqual(e?.tipo === 'mensagem' && e.referral, {
    sourceId: '120208764839270123',
    ctwaClid: 'ARAkLkA8rmlFeiCktEJQ-QTwRiyYHAFDLMNDBH0CD3qpjd0HR4irJ6LEkR7JwLF4XvnO-E8LAxs',
    titulo: 'Torre Bela Vista',
    corpo: 'Conheça o decorado',
  });
});

test('áudio e imagem vêm com a mídia a baixar, e a legenda da imagem é o texto', () => {
  assert.deepEqual(ler(p.audio), [
    {
      tipo: 'mensagem',
      ...BASE,
      waMessageId: 'wamid.AUDIO',
      texto: '',
      midia: { tipo: 'audio', waMediaId: '1908647269898587', mime: 'audio/ogg; codecs=opus' },
    },
  ]);
  assert.deepEqual(ler(p.imagem), [
    {
      tipo: 'mensagem',
      ...BASE,
      waMessageId: 'wamid.IMAGEM',
      texto: 'É esse o prédio?',
      midia: { tipo: 'imagem', waMediaId: '2754859441498128', mime: 'image/jpeg' },
    },
  ]);
});

test('vídeo, documento e figurinha são lidos com o tipo da mídia (A9)', () => {
  const tipos = [p.video, p.documento, p.figurinha].map((payload) => {
    const [e] = ler(payload);
    return e?.tipo === 'mensagem' ? e.midia?.tipo : null;
  });
  assert.deepEqual(tipos, ['video', 'documento', 'figurinha']);
});

test('botão de template e botão interativo viram texto (A9, B8)', () => {
  assert.deepEqual(ler(p.botao), [{ tipo: 'mensagem', ...BASE, waMessageId: 'wamid.BOTAO', texto: 'Confirmo' }]);
  assert.deepEqual(ler(p.botaoInterativo), [
    { tipo: 'mensagem', ...BASE, waMessageId: 'wamid.INTERATIVO', texto: 'Preciso remarcar', opcaoId: 'remarcar' },
  ]);
});

test('o toque num item de lista vem com o rótulo no texto e o id da opção', () => {
  assert.deepEqual(ler(p.itemDeLista), [
    {
      tipo: 'mensagem',
      ...BASE,
      waMessageId: 'wamid.LISTA',
      texto: 'De R$ 2.500 a R$ 4.000',
      opcaoId: 'renda:de_2500_a_4000',
    },
  ]);
});

test('localização vira texto com nome, endereço e coordenadas (A9)', () => {
  const [com] = ler(p.localizacao);
  assert.equal(
    com?.tipo === 'mensagem' && com.texto,
    '[o lead enviou uma localização: Edifício Copan, Av. Ipiranga, 200, República (-23.5557714, -46.6395571)]',
  );
  const [sem] = ler(p.localizacaoSemEndereco);
  assert.equal(sem?.tipo === 'mensagem' && sem.texto, '[o lead enviou uma localização: -23.5557714, -46.6395571]');
});

test('reação é um evento próprio, com a mensagem reagida, e a reação removida vem sem emoji (A9)', () => {
  assert.deepEqual(ler(p.reacao), [
    { tipo: 'reacao', ...BASE, waMessageId: 'wamid.REACAO', alvoWaMessageId: 'wamid.ALVO', emoji: '👍' },
  ]);
  assert.deepEqual(ler(p.reacaoRemovida), [
    { tipo: 'reacao', ...BASE, waMessageId: 'wamid.REACAO2', alvoWaMessageId: 'wamid.ALVO', emoji: null },
  ]);
});

test('contato e tipo desconhecido são lidos como mensagem sem conteúdo legível (A9)', () => {
  assert.deepEqual(ler(p.contato), [
    { tipo: 'mensagem', ...BASE, waMessageId: 'wamid.CONTATO', texto: '', semLeitura: 'contato' },
  ]);
  assert.deepEqual(ler(p.naoSuportada), [
    { tipo: 'mensagem', ...BASE, waMessageId: 'wamid.OUTRA', texto: '', semLeitura: 'desconhecido' },
  ]);
  const futuro = p.recebida('wamid.FUTURO', { type: 'tipo_que_ainda_nao_existe', tipo_que_ainda_nao_existe: {} });
  assert.deepEqual(ler(futuro), [
    { tipo: 'mensagem', ...BASE, waMessageId: 'wamid.FUTURO', texto: '', semLeitura: 'desconhecido' },
  ]);
});

test('lead com nome de usuário chega só com o BSUID', () => {
  const [e] = ler(p.soComBsuid);
  assert.deepEqual(e?.tipo === 'mensagem' && e.de, { telefone: null, bsuid: p.BSUID, nomePerfil: 'Marina Souza' });
});

test('os status trazem o wamid, o id da Mensagem e a hora, e o failed traz o código do erro', () => {
  const data = new Date(1796731260 * 1000);
  const base = { tipo: 'status', phoneNumberId: p.PHONE_NUMBER_ID, waMessageId: 'wamid.SAIDA', data };
  const id = '0193a1b2-0000-7000-8000-000000000001';
  assert.deepEqual(ler(p.statusEnviada), [{ ...base, status: 'enviada', mensagemId: id, codigoErro: null }]);
  assert.deepEqual(ler(p.statusEntregue), [{ ...base, status: 'entregue', mensagemId: null, codigoErro: null }]);
  assert.deepEqual(ler(p.statusLida), [{ ...base, status: 'lida', mensagemId: null, codigoErro: null }]);
  assert.deepEqual(ler(p.statusFalhou), [{ ...base, status: 'falhou', mensagemId: id, codigoErro: '131047' }]);
  assert.deepEqual(ler(p.statusDesconhecido), []);
});

test('o erro no nível do valor vira um evento de erro, com código e detalhe', () => {
  assert.deepEqual(ler(p.erroDaConta), [
    {
      tipo: 'erro',
      phoneNumberId: p.PHONE_NUMBER_ID,
      codigo: '130429',
      detalhe: 'Message failed to send because there were too many messages sent from this phone number',
    },
  ]);
});

test('um POST com várias entradas devolve todos os eventos, na ordem', () => {
  assert.deepEqual(
    ler(p.lote).map((e) => e.tipo),
    ['mensagem', 'mensagem', 'status'],
  );
});

test('payload de outro canal, de outro campo ou vazio não gera evento', () => {
  assert.deepEqual(ler(p.outroCampo), []);
  assert.deepEqual(ler({ origem: 'simulador', mensagens: [] }), []);
  assert.deepEqual(ler(null), []);
  assert.deepEqual(ler({ object: 'whatsapp_business_account', entry: [] }), []);
});

test('mensagem sem id ou sem remetente lança erro, para o job falhar e aparecer no log', () => {
  const semId = p.recebida('', { type: 'text', text: { body: 'x' } });
  assert.throws(() => ler(semId));
  const semRemetente = JSON.parse(JSON.stringify(p.soComBsuid)) as {
    entry: { changes: { value: { messages: Record<string, unknown>[] } }[] }[];
  };
  delete semRemetente.entry[0]!.changes[0]!.value.messages[0]!.from_user_id;
  assert.throws(() => ler(semRemetente));
});

// --- Envio ---

test('o texto sai para o número do lead, com o id da Mensagem em biz_opaque_callback_data', async () => {
  const { canal, chamadas } = canalCom(aceita);
  const r = await canal.enviarTexto({ ...ENVIO, texto: 'Olá, Marina!' });
  assert.deepEqual(r, { status: 'enviada', waMessageId: 'wamid.NOVA' });
  assert.equal(chamadas.length, 1);
  const [c] = chamadas;
  assert.equal(c!.url, `https://graph.facebook.com/v27.0/${p.PHONE_NUMBER_ID}/messages`);
  assert.equal(c!.init.method, 'POST');
  const cabecalhos = new Headers(c!.init.headers);
  assert.equal(cabecalhos.get('authorization'), 'Bearer token-de-teste');
  assert.equal(cabecalhos.get('content-type'), 'application/json');
  assert.deepEqual(c!.corpo, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: p.TELEFONE,
    type: 'text',
    text: { body: 'Olá, Marina!' },
    biz_opaque_callback_data: ENVIO.mensagemId,
  });
});

test('sem telefone, o envio usa recipient com o BSUID', async () => {
  const { canal, chamadas } = canalCom(aceita);
  await canal.enviarTexto({ ...ENVIO, destino: { telefone: null, bsuid: p.BSUID }, texto: 'oi' });
  assert.equal(chamadas[0]!.corpo!.recipient, p.BSUID);
  assert.equal('to' in chamadas[0]!.corpo!, false);
});

test('a mídia sai por link, com a legenda, e o documento leva o nome do arquivo', async () => {
  const { canal, chamadas } = canalCom(aceita);
  await canal.enviarMidia({
    ...ENVIO,
    tipo: 'imagem',
    link: 'https://cdn.exemplo/planta.jpg',
    legenda: 'Planta de 2 dorms',
  });
  await canal.enviarMidia({
    ...ENVIO,
    tipo: 'documento',
    link: 'https://cdn.exemplo/book.pdf',
    nomeArquivo: 'book.pdf',
  });
  assert.deepEqual(chamadas[0]!.corpo, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: p.TELEFONE,
    type: 'image',
    image: { link: 'https://cdn.exemplo/planta.jpg', caption: 'Planta de 2 dorms' },
    biz_opaque_callback_data: ENVIO.mensagemId,
  });
  assert.equal(chamadas[1]!.corpo!.type, 'document');
  assert.deepEqual(chamadas[1]!.corpo!.document, { link: 'https://cdn.exemplo/book.pdf', filename: 'book.pdf' });
});

test('o template sai com nome, idioma e os parâmetros nomeados do corpo', async () => {
  const { canal, chamadas } = canalCom(aceita);
  const r = await canal.enviarTemplate({
    ...ENVIO,
    nome: 'visita_lembrete',
    idioma: 'pt_BR',
    parametros: { nome: 'Marina', produto: 'Torre Bela Vista', hora: '15h' },
  });
  assert.deepEqual(r, { status: 'enviada', waMessageId: 'wamid.NOVA' });
  assert.deepEqual(chamadas[0]!.corpo, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: p.TELEFONE,
    type: 'template',
    template: {
      name: 'visita_lembrete',
      language: { code: 'pt_BR' },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', parameter_name: 'nome', text: 'Marina' },
            { type: 'text', parameter_name: 'produto', text: 'Torre Bela Vista' },
            { type: 'text', parameter_name: 'hora', text: '15h' },
          ],
        },
      ],
    },
    biz_opaque_callback_data: ENVIO.mensagemId,
  });
});

test('até 3 opções saem como botões de resposta, com o id e o rótulo de cada uma', async () => {
  const { canal, chamadas } = canalCom(aceita);
  const r = await canal.enviarInterativa({
    ...ENVIO,
    texto: 'Onde você mora hoje?',
    formato: 'botoes',
    itens: [
      { id: 'moradia:aluguel', rotulo: 'Aluguel' },
      { id: 'moradia:familia', rotulo: 'Com a família' },
    ],
  });
  assert.deepEqual(r, { status: 'enviada', waMessageId: 'wamid.NOVA' });
  const corpo = chamadas[0]!.corpo!;
  assert.equal(corpo.type, 'interactive');
  assert.equal(corpo.biz_opaque_callback_data, ENVIO.mensagemId);
  assert.deepEqual(corpo.interactive, {
    type: 'button',
    body: { text: 'Onde você mora hoje?' },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'moradia:aluguel', title: 'Aluguel' } },
        { type: 'reply', reply: { id: 'moradia:familia', title: 'Com a família' } },
      ],
    },
  });
});

test('a lista sai com o botão que a abre e uma seção com os itens', async () => {
  const { canal, chamadas } = canalCom(aceita);
  await canal.enviarInterativa({
    ...ENVIO,
    texto: 'Em qual faixa fica a renda?',
    formato: 'lista',
    itens: [
      { id: 'renda:ate_2500', rotulo: 'Até R$ 2.500' },
      { id: 'renda:acima_9000', rotulo: 'Acima de R$ 9.000' },
    ],
  });
  assert.deepEqual(chamadas[0]!.corpo!.interactive, {
    type: 'list',
    body: { text: 'Em qual faixa fica a renda?' },
    action: {
      button: 'Ver opções',
      sections: [
        {
          rows: [
            { id: 'renda:ate_2500', title: 'Até R$ 2.500' },
            { id: 'renda:acima_9000', title: 'Acima de R$ 9.000' },
          ],
        },
      ],
    },
  });
});

test('o indicador de digitação marca a mensagem do lead como lida', async () => {
  const { canal, chamadas } = canalCom(() => json({ success: true }));
  await canal.digitando({ phoneNumberId: p.PHONE_NUMBER_ID, waMessageId: 'wamid.TEXTO' });
  assert.equal(chamadas[0]!.url, `https://graph.facebook.com/v27.0/${p.PHONE_NUMBER_ID}/messages`);
  assert.deepEqual(chamadas[0]!.corpo, {
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: 'wamid.TEXTO',
    typing_indicator: { type: 'text' },
  });
});

// --- Classificação de erros ---

test('classificação de erros do envio, em tabela', async () => {
  const tabela: [string, Response, unknown][] = [
    ['HTTP 429 repete', erroMeta(4, 429), { status: 'repetir', codigoErro: '4', esperaMinimaMs: 0 }],
    ['HTTP 500 repete', erroMeta(131000, 500), { status: 'repetir', codigoErro: '131000', esperaMinimaMs: 0 }],
    [
      'HTTP 503 sem corpo da Meta repete',
      new Response('bad gateway', { status: 503 }),
      { status: 'repetir', codigoErro: 'http_503', esperaMinimaMs: 0 },
    ],
    [
      '130429 (vazão do número) repete',
      erroMeta(130429, 400),
      { status: 'repetir', codigoErro: '130429', esperaMinimaMs: 0 },
    ],
    [
      '131056 (par de números) repete depois de 6 s',
      erroMeta(131056, 400),
      { status: 'repetir', codigoErro: '131056', esperaMinimaMs: 6000 },
    ],
    ['131047 (janela fechada) é definitivo', erroMeta(131047, 400), { status: 'falhou', codigoErro: '131047' }],
    ['131026 (não entregável) é definitivo', erroMeta(131026, 400), { status: 'falhou', codigoErro: '131026' }],
    ['131049 (engajamento) não repete (C9)', erroMeta(131049, 400), { status: 'falhou', codigoErro: '131049' }],
    ['190 (token inválido) é definitivo', erroMeta(190, 401), { status: 'falhou', codigoErro: '190' }],
    [
      'HTTP 400 sem corpo da Meta é definitivo',
      new Response('', { status: 400 }),
      { status: 'falhou', codigoErro: 'http_400' },
    ],
    ['200 sem id de mensagem fica incerta', json({ messaging_product: 'whatsapp' }), { status: 'incerta' }],
  ];
  for (const [nome, resposta, esperado] of tabela) {
    const { canal } = canalCom(() => resposta);
    assert.deepEqual(await canal.enviarTexto({ ...ENVIO, texto: 'oi' }), esperado, nome);
  }
});

test('timeout ou queda da conexão deixam o envio incerto', async () => {
  const { canal } = canalCom(() => Promise.reject(new DOMException('The operation timed out', 'TimeoutError')));
  assert.deepEqual(await canal.enviarTexto({ ...ENVIO, texto: 'oi' }), { status: 'incerta' });
});

test('o envio leva um sinal de cancelamento, para o timeout valer', async () => {
  const { canal, chamadas } = canalCom(aceita);
  await canal.enviarTexto({ ...ENVIO, texto: 'oi' });
  assert.ok(chamadas[0]!.init.signal instanceof AbortSignal);
});

test('sem token, o adaptador não é criado', () => {
  assert.throws(() => criarCanalWhatsapp({ token: '' }));
});

// --- Mídia recebida ---

test('a mídia é baixada em dois passos: a URL pelo id, e o arquivo pela URL, os dois com o token', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const { canal, chamadas } = canalCom((c) =>
    c.url.endsWith('/1908647269898587')
      ? json({ url: 'https://lookaside.fbsbx.com/arquivo?mid=1', mime_type: 'audio/ogg; codecs=opus', file_size: 4 })
      : new Response(bytes, { headers: { 'content-type': 'audio/ogg' } }),
  );
  const midia = await canal.baixarMidia({ phoneNumberId: p.PHONE_NUMBER_ID, waMediaId: '1908647269898587' });
  assert.deepEqual([...midia.bytes], [1, 2, 3, 4]);
  assert.equal(midia.mime, 'audio/ogg; codecs=opus');
  assert.deepEqual(
    chamadas.map((c) => c.url),
    ['https://graph.facebook.com/v27.0/1908647269898587', 'https://lookaside.fbsbx.com/arquivo?mid=1'],
  );
  for (const c of chamadas) assert.equal(new Headers(c.init.headers).get('authorization'), 'Bearer token-de-teste');
});

test('mídia que a Meta não entrega lança erro', async () => {
  const semUrl = canalCom(() => erroMeta(100, 400));
  await assert.rejects(semUrl.canal.baixarMidia({ phoneNumberId: p.PHONE_NUMBER_ID, waMediaId: 'x' }));
  const semArquivo = canalCom((c) =>
    c.url.endsWith('/x') ? json({ url: 'https://l/arq' }) : new Response('', { status: 404 }),
  );
  await assert.rejects(semArquivo.canal.baixarMidia({ phoneNumberId: p.PHONE_NUMBER_ID, waMediaId: 'x' }));
});
