// Mensagens do portão de triagem (A46). Fonte: docs/textos-fixos.md. As perguntas em si ficam no banco,
// em Produtos e WaAccounts; aqui está só o que vai em volta delas.

/** Depois de dois-pontos, a pergunta começa com minúscula. Sigla continua como está. */
const emMinuscula = (pergunta: string) =>
  /^\p{Lu}\p{Lu}/u.test(pergunta) ? pergunta : pergunta.charAt(0).toLocaleLowerCase('pt-BR') + pergunta.slice(1);

export const TEXTOS_PORTAO = Object.freeze({
  pergunta: (p: { pergunta: string; produto: string | null; nome: string | null }) =>
    [
      p.nome ? `Oi, ${p.nome}!` : 'Oi!',
      ...(p.produto ? [`Aqui é o atendimento do ${p.produto}.`] : []),
      `Para eu te ajudar do jeito certo, me conta: ${emMinuscula(p.pergunta)}`,
    ].join(' '),
  perguntaDeNovo: (pergunta: string) => `Só para eu entender o que você procura: ${emMinuscula(pergunta)}`,
  nome: (oferecido: string | null) =>
    oferecido
      ? `Entendi! Posso te chamar de ${oferecido}? Se preferir outro nome, é só me dizer.`
      : 'Entendi! E como posso te chamar?',
  nomeDeNovo: 'Só para eu saber como falar com você: qual nome você prefere que eu use?',
});
