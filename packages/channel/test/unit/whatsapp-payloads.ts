// Payloads de exemplo do webhook da WhatsApp Cloud API (campo `messages`), no formato da
// documentação da Meta. Os ids e os números são fictícios.

export const PHONE_NUMBER_ID = '106540352242922';
export const TELEFONE = '5511988887777';
export const BSUID = 'BR.13491208655302741918';

type Objeto = Record<string, unknown>;

const envelope = (value: Objeto): Objeto => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: '102290129340398',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '551140028922', phone_number_id: PHONE_NUMBER_ID },
            ...value,
          },
        },
      ],
    },
  ],
});

const CONTATO = { profile: { name: 'Marina Souza' }, wa_id: TELEFONE, user_id: BSUID };

/** Mensagem recebida: os campos comuns mais o objeto do tipo. */
export const recebida = (id: string, tipo: Objeto, extra: Objeto = {}): Objeto =>
  envelope({
    contacts: [CONTATO],
    messages: [{ from: TELEFONE, from_user_id: BSUID, id, timestamp: '1796731200', ...tipo, ...extra }],
  });

export const texto = recebida('wamid.TEXTO', { type: 'text', text: { body: 'Oi, vi o anúncio' } });

export const textoDeAnuncio = recebida(
  'wamid.ANUNCIO',
  { type: 'text', text: { body: 'Quero saber mais' } },
  {
    referral: {
      source_url: 'https://fb.me/abc',
      source_id: '120208764839270123',
      source_type: 'ad',
      headline: 'Torre Bela Vista',
      body: 'Conheça o decorado',
      media_type: 'image',
      ctwa_clid: 'ARAkLkA8rmlFeiCktEJQ-QTwRiyYHAFDLMNDBH0CD3qpjd0HR4irJ6LEkR7JwLF4XvnO-E8LAxs',
    },
  },
);

export const audio = recebida('wamid.AUDIO', {
  type: 'audio',
  audio: { mime_type: 'audio/ogg; codecs=opus', sha256: 'abc=', id: '1908647269898587', voice: true },
});

export const imagem = recebida('wamid.IMAGEM', {
  type: 'image',
  image: { caption: 'É esse o prédio?', mime_type: 'image/jpeg', sha256: 'def=', id: '2754859441498128' },
});

export const video = recebida('wamid.VIDEO', {
  type: 'video',
  video: { mime_type: 'video/mp4', sha256: 'ghi=', id: '1166846181421424' },
});

export const documento = recebida('wamid.DOC', {
  type: 'document',
  document: { filename: 'holerite.pdf', mime_type: 'application/pdf', sha256: 'jkl=', id: '4961492737295061' },
});

export const figurinha = recebida('wamid.FIGURINHA', {
  type: 'sticker',
  sticker: { mime_type: 'image/webp', sha256: 'mno=', id: '1908647269898588', animated: false },
});

/** Resposta rápida de template ("Confirmo", "Preciso remarcar"). */
export const botao = recebida(
  'wamid.BOTAO',
  { type: 'button', button: { payload: 'Confirmo', text: 'Confirmo' } },
  { context: { from: '551140028922', id: 'wamid.TEMPLATE' } },
);

export const botaoInterativo = recebida('wamid.INTERATIVO', {
  type: 'interactive',
  interactive: { type: 'button_reply', button_reply: { id: 'remarcar', title: 'Preciso remarcar' } },
});

export const itemDeLista = recebida('wamid.LISTA', {
  type: 'interactive',
  interactive: {
    type: 'list_reply',
    list_reply: { id: 'renda:de_2500_a_4000', title: 'De R$ 2.500 a R$ 4.000' },
  },
});

export const localizacao = recebida('wamid.LOCAL', {
  type: 'location',
  location: {
    latitude: -23.5557714,
    longitude: -46.6395571,
    name: 'Edifício Copan',
    address: 'Av. Ipiranga, 200, República',
  },
});

export const localizacaoSemEndereco = recebida('wamid.LOCAL2', {
  type: 'location',
  location: { latitude: -23.5557714, longitude: -46.6395571 },
});

export const reacao = recebida('wamid.REACAO', {
  type: 'reaction',
  reaction: { message_id: 'wamid.ALVO', emoji: '👍' },
});

/** A reação removida chega sem o emoji. */
export const reacaoRemovida = recebida('wamid.REACAO2', {
  type: 'reaction',
  reaction: { message_id: 'wamid.ALVO' },
});

export const contato = recebida('wamid.CONTATO', {
  type: 'contacts',
  contacts: [{ name: { formatted_name: 'João' }, phones: [{ phone: '+55 11 97777-6666', type: 'CELL' }] }],
});

export const naoSuportada = recebida('wamid.OUTRA', {
  type: 'unsupported',
  errors: [{ code: 131051, title: 'Message type unknown', message: 'Message type unknown' }],
});

/** Lead com nome de usuário: o telefone não vem, só o BSUID. */
export const soComBsuid = envelope({
  contacts: [{ profile: { name: 'Marina Souza', username: 'marina.s' }, user_id: BSUID }],
  messages: [{ from_user_id: BSUID, id: 'wamid.BSUID', timestamp: '1796731200', type: 'text', text: { body: 'oi' } }],
});

const status = (s: Objeto): Objeto =>
  envelope({ statuses: [{ timestamp: '1796731260', recipient_id: TELEFONE, ...s }] });

export const statusEnviada = status({
  id: 'wamid.SAIDA',
  status: 'sent',
  biz_opaque_callback_data: '0193a1b2-0000-7000-8000-000000000001',
  conversation: { id: 'c1', origin: { type: 'service' } },
  pricing: { billable: false, pricing_model: 'PMP', category: 'service', type: 'free_customer_service' },
});
export const statusEntregue = status({ id: 'wamid.SAIDA', status: 'delivered' });
export const statusLida = status({ id: 'wamid.SAIDA', status: 'read' });
export const statusFalhou = status({
  id: 'wamid.SAIDA',
  status: 'failed',
  biz_opaque_callback_data: '0193a1b2-0000-7000-8000-000000000001',
  errors: [
    {
      code: 131047,
      title: 'Re-engagement message',
      message: 'Re-engagement message',
      error_data: { details: 'Message failed to send because more than 24 hours have passed' },
      href: 'https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes/',
    },
  ],
});
/** Status que não mexe na entrega (por exemplo, áudio reproduzido). */
export const statusDesconhecido = status({ id: 'wamid.SAIDA', status: 'played' });

/** Erro no nível do valor: não é de uma mensagem. */
export const erroDaConta = envelope({
  errors: [
    {
      code: 130429,
      title: 'Rate limit hit',
      message: 'Rate limit hit',
      error_data: {
        details: 'Message failed to send because there were too many messages sent from this phone number',
      },
    },
  ],
});

/** Um POST com duas mensagens e um status em entradas diferentes. */
export const lote: Objeto = {
  object: 'whatsapp_business_account',
  entry: [...(texto.entry as Objeto[]), ...(audio.entry as Objeto[]), ...(statusEntregue.entry as Objeto[])],
};

/** Campo que o app não usa (por exemplo, atualização de template). */
export const outroCampo: Objeto = {
  object: 'whatsapp_business_account',
  entry: [{ id: '1', changes: [{ field: 'message_template_status_update', value: { event: 'APPROVED' } }] }],
};
