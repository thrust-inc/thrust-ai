// Portão de triagem (A46): o que se decide por regra, sem modelo. Mensagem vazia, nome do perfil que
// dá para oferecer e os dois jeitos de dizer o nome que não deixam dúvida. O resto é do verificador.

/** Caixa baixa, sem acento, sem pontuação nem emoji, e com os espaços normalizados. */
export function normalizarMensagem(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Marcador de mídia ou de mensagem que o agente não lê, e a reação, que também entra como texto. */
const SEM_LEITURA = /^\[o lead (?:enviou|reagiu)[^\]]*\]/;
const AUDIO = /^\[áudio do lead\]/;

const CUMPRIMENTO =
  /(?<!\S)(?:o+i+e*|ola+|opa+|hey|hello|e ai|bom dia|boa tarde|boa noite|tudo (?:bem|bom)|td bem|como vai)(?!\S)/g;
const RISADA = /(?<!\S)(?:k{2,}|(?:rs)+|(?:h[aeiu]){2,}h?|(?:hua)+)(?!\S)/g;

/**
 * Não diz nada que o portão possa usar: cumprimento, risada, emoji, texto sem letras, figurinha e o
 * que mais o agente não lê, ou a mensagem pronta do anúncio sem alteração.
 */
export function ehMensagemVazia(texto: string, mensagensProntas: readonly string[]): boolean {
  const limpo = normalizarMensagem(texto.trim().replace(SEM_LEITURA, '').replace(AUDIO, ''));
  if (!/\p{L}/u.test(limpo)) return true;
  if (mensagensProntas.some((m) => normalizarMensagem(m) === limpo)) return true;
  return limpo.replace(CUMPRIMENTO, ' ').replace(RISADA, ' ').trim() === '';
}

const PALAVRA_DE_NOME = /^\p{L}+(?:['’-]\p{L}+)*$/u;
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
const TAMANHO_MAXIMO_NOME = 40;

/** De 1 a 3 palavras, só letras, com a inicial maiúscula. O que não tem cara de nome é nulo. */
function formatarNome(texto: string): string | null {
  const palavras = texto.normalize('NFC').trim().split(/\s+/);
  if (palavras.length > 3 || texto.length > TAMANHO_MAXIMO_NOME) return null;
  if (!palavras.every((p) => PALAVRA_DE_NOME.test(p))) return null;
  return palavras
    .map((p, i) =>
      p
        .toLocaleLowerCase('pt-BR')
        .replace(/^\p{L}|(?<=['’-])\p{L}/gu, (l, posicao: number) =>
          i > 0 && posicao === 0 && LIGACAO.has(p.toLocaleLowerCase('pt-BR')) ? l : l.toLocaleUpperCase('pt-BR'),
        ),
    )
    .join(' ');
}

/** O primeiro nome do perfil do WhatsApp, para oferecer ao lead. Apelido, loja e emoji não servem. */
export function nomeDoPerfil(nomePerfil: string | null): string | null {
  const nome = nomePerfil ? formatarNome(nomePerfil) : null;
  const primeiro = nome?.split(' ')[0] ?? '';
  return primeiro.length > 1 ? primeiro : null;
}

const CONFIRMACAO = /^(?:sim|pode|claro|isso|ok|okay|beleza|blz|certo|uhum|aham)(?: (?:sim|pode|ser|claro|mesmo|ai))*$/;
const JOINHA = /^👍\p{Emoji_Modifier}?$/u;
const APRESENTACAO = /^(?:pode )?(?:me chamar? de|meu nome [eé])\s+(.+?)[\s.!]*$/iu;
/** "Me chama de novo" não é nome. */
const NAO_E_NOME = new Set(['novo', 'volta', 'noite', 'tarde', 'manha', 'amanha', 'dia']);

/**
 * O nome, quando a mensagem inteira é uma confirmação do nome oferecido, "me chama de X" ou "meu nome
 * é X". Com mais de uma palavra, o X precisa vir com as iniciais maiúsculas: sem isso, não dá para
 * separar "Maria Clara" de "Ju por favor", e quem lê é o verificador.
 */
export function lerNomePorRegra(texto: string, nomeOferecido: string | null): string | null {
  const limpo = texto.trim().replace(AUDIO, '').trim();
  if (nomeOferecido && (JOINHA.test(limpo) || CONFIRMACAO.test(normalizarMensagem(limpo)))) return nomeOferecido;
  const dito = APRESENTACAO.exec(limpo.normalize('NFC'))?.[1];
  if (!dito || NAO_E_NOME.has(normalizarMensagem(dito))) return null;
  const palavras = dito.split(/\s+/);
  const comoNome = palavras.every((p) => /^\p{Lu}/u.test(p) || LIGACAO.has(p));
  return palavras.length === 1 || comoNome ? formatarNome(dito) : null;
}

/**
 * O nome que o verificador devolveu, se tem cara de nome e se o lead o escreveu, ou se é o oferecido.
 * É o que impede um texto qualquer de voltar ao lead, ou de chegar ao agente, como se fosse um nome.
 */
export function nomeConferido(
  nome: string | null,
  textos: readonly string[],
  nomeOferecido: string | null,
): string | null {
  const formatado = nome ? formatarNome(nome) : null;
  if (!formatado) return null;
  const procurado = normalizarMensagem(formatado);
  if (nomeOferecido && normalizarMensagem(nomeOferecido) === procurado) return nomeOferecido;
  const escrito = ` ${textos.map(normalizarMensagem).join(' ')} `;
  return escrito.includes(` ${procurado} `) ? formatado : null;
}
