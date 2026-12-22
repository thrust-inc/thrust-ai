// As tools do agente. O modelo preenche só o que o schema mostra; os ids de lead, conversa, turno
// e produto ativo vêm do turno em curso. Toda escrita roda como dono do turno (comoDono), e cada
// regra fica no DOMAIN: aqui só se lê o argumento e se chama a função.
import {
  CTX_AGENTE,
  agendarVisita,
  alterarVisita,
  buscarIndicacoes,
  calcularAndamento,
  comoDono,
  conferirAssuntosReservados,
  consultarPrecoPlanta,
  consultarProduto,
  definirPerfilComprador,
  definirProdutoAtivo,
  encerrarConversa,
  enviarMidia,
  faixaDeRenda,
  gravarDadosLead,
  lerPassagensFeitas,
  lerRespostas,
  marcarInteresse,
  marcarSeNaoHaIndicacao,
  obterJanelaVisitas,
  ORIENTACAO_INDICACAO,
  podeIrParaProduto,
  registrarFicha,
  registrarRespostaDoLead,
  registrarResultadoVisita,
  rendaInformada,
  REQUISITOS_QUALIFICACAO,
  responder,
  transferirParaHumano,
  validarTextoDoModelo,
  type Db,
  type AcaoVisita,
  type DadosLeadInformados,
  type ErroTool,
  type FichaProduto,
  type ModeloDeAtendimento,
  type NomeTool,
  type QualificacaoCalculada,
  type RequisitoQualificacao,
  type Relogio,
  type Transacao,
  type TurnoEmCurso,
} from '@thrust/domain';
import type { DefinicaoTool, SchemaParametros } from './modelo.ts';

export type ContextoTool = {
  db: Db;
  relogio: Relogio;
  turno: TurnoEmCurso;
  conversaId: string;
  leadId: string;
  produtoAtivoId: string | null;
  /** O modelo de atendimento que conduz a conversa, já resolvido para o produto. Vazio = conversa sem modelo. */
  atendimento?: ModeloDeAtendimento;
};

type Args = Record<string, unknown>;
type Tool = DefinicaoTool & { nome: NomeTool; executar(args: Args, ctx: ContextoTool): Promise<unknown> };

/** Argumento com o tipo errado: o GUARD devolve parametro_invalido sem chamar o DOMAIN. */
export class ErroArgumento extends Error {}

const texto = (a: Args, k: string, obrigatorio = false): string | undefined => {
  const v = a[k];
  if (v === undefined || v === null) {
    if (obrigatorio) throw new ErroArgumento(`${k} é obrigatório`);
    return undefined;
  }
  if (typeof v !== 'string') throw new ErroArgumento(`${k} deve ser texto`);
  return v;
};
const inteiro = (a: Args, k: string): number | undefined => {
  const v = a[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new ErroArgumento(`${k} deve ser um inteiro`);
  return v;
};
const numero = (a: Args, k: string): number | undefined => {
  const v = a[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0)
    throw new ErroArgumento(`${k} deve ser um número positivo`);
  return v;
};
const booleano = (a: Args, k: string): boolean | undefined => {
  const v = a[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') throw new ErroArgumento(`${k} deve ser true ou false`);
  return v;
};
const textos = (a: Args, k: string): string[] | undefined => {
  const v = a[k];
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string'))
    throw new ErroArgumento(`${k} deve ser lista de textos`);
  return v;
};
const objetoDeTextos = (a: Args, k: string): Record<string, string> | undefined => {
  const v = a[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'object' || Array.isArray(v) || !Object.values(v).every((x) => typeof x === 'string')) {
    throw new ErroArgumento(`${k} deve ser um objeto de textos`);
  }
  return v as Record<string, string>;
};
const data = (a: Args, k: string, obrigatorio = true): Date | undefined => {
  const v = texto(a, k, obrigatorio);
  if (v === undefined) return undefined;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new ErroArgumento(`${k} deve estar em ISO 8601`);
  return d;
};

const SEM_PRODUTO = {
  ok: false,
  codigo: 'parametro_invalido',
  orientacao: 'Não há produto ativo na conversa: use buscarProdutos ou informe o produtoId.',
} as const;
const INDICACAO_NAO_PERMITIDA = {
  ok: false,
  codigo: 'indicacao_nao_permitida',
  orientacao: ORIENTACAO_INDICACAO.naoPermitida,
} as const;
/**
 * O produto da chamada: o produtoId informado ou o produto ativo. Para outro produto, a trava da
 * indicação (A37) é conferida antes de a tool agir: o lead só vai para o que a regra da origem permite.
 */
async function produtoDe(
  a: Args,
  ctx: ContextoTool,
): Promise<{ produtoId: string } | { recusa: typeof SEM_PRODUTO | typeof INDICACAO_NAO_PERMITIDA }> {
  const produtoId = texto(a, 'produtoId') ?? ctx.produtoAtivoId;
  if (!produtoId) return { recusa: SEM_PRODUTO };
  // O produto ativo já é o da conversa: a trava vale para a ida a outro produto.
  if (produtoId === ctx.produtoAtivoId) return { produtoId };
  const permitido = await podeIrParaProduto(ctx.db.cliente(CTX_AGENTE), {
    conversaId: ctx.conversaId,
    leadId: ctx.leadId,
    produtoId,
  });
  return permitido ? { produtoId } : { recusa: INDICACAO_NAO_PERMITIDA };
}
const comoDonoDo = <T>(ctx: ContextoTool, fn: (tx: Transacao) => Promise<T>) =>
  comoDono(ctx.db, ctx.turno, ctx.relogio, (tx) => fn(tx));
/** Produtos em que o dado novo apagou a marcação de interesse, com o que falta e a visita mantida. */
async function marcacoesRemovidas(
  tx: Transacao,
  ctx: ContextoTool,
  qualificacoes: Record<string, QualificacaoCalculada>,
) {
  const ids = Object.keys(qualificacoes).filter((id) => qualificacoes[id]!.marcacaoRemovida);
  if (!ids.length) return [];
  const produtos = await tx.produtos.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } });
  const visitas = await tx.visitas.findMany({
    where: { leadId: ctx.leadId, produtoId: { in: ids }, status: 'agendada', dataHora: { gt: ctx.relogio.agora() } },
    select: { produtoId: true },
  });
  return ids.map((id) => ({
    produtoId: id,
    produto: produtos.find((p) => p.id === id)?.nome ?? null,
    status: qualificacoes[id]!.status,
    camposFaltando: qualificacoes[id]!.compatibilidade.camposFaltando,
    requisitoNaoAtendido: qualificacoes[id]!.compatibilidade.requisitoNaoAtendido,
    requisitoContornavel: qualificacoes[id]!.compatibilidade.contornavel,
    visitaMantida: visitas.some((v) => v.produtoId === id),
  }));
}
const schema = (properties: SchemaParametros['properties'], required: string[] = []): SchemaParametros => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const PRODUTO_ID = {
  type: 'string',
  description: 'Opcional: id de um produto devolvido por buscarProdutos. Sem ele, vale o produto ativo da conversa.',
};
const SEM_ATENDIMENTO = {
  ok: false,
  codigo: 'parametro_invalido',
  orientacao: 'Esta conversa não é conduzida por um modelo de atendimento.',
} as const;
const CATEGORIAS = ['fora_do_escopo', 'negociacao', 'juridico', 'pediu_humano', 'reclamacao'];
const SINAIS = ['prazo', 'recursos', 'motivacao', 'decisao', 'perguntas_comprador', 'visita'];

/** Texto que vai ao lead não toca em assunto reservado do produto ativo. */
async function recusaPorAssuntoReservado(ctx: ContextoTool, textoAoLead: string): Promise<ErroTool | null> {
  if (!ctx.produtoAtivoId) return null;
  const reservado = await conferirAssuntosReservados(ctx.db.cliente(CTX_AGENTE), ctx.produtoAtivoId, textoAoLead);
  if (!reservado) return null;
  return {
    ok: false,
    codigo: 'assunto_reservado',
    orientacao: `A mensagem não foi enviada: "${reservado.termo}" é de um assunto reservado do produto (${reservado.assunto.assunto}), que não vai ao lead. Reescreva sem tocar nesse assunto. ${reservado.assunto.dizer}`,
  };
}

const tools: Tool[] = [
  {
    nome: 'responder',
    descricao: 'Envia uma mensagem de texto ao lead. É o único jeito de falar com ele.',
    parametros: schema(
      {
        texto: { type: 'string', description: 'O texto da mensagem.' },
        categoria: {
          type: 'string',
          enum: CATEGORIAS,
          description: 'Opcional: o assunto quando ele foge do atendimento.',
        },
        conversaReal: {
          type: 'boolean',
          description:
            'Se o lead, na conversa até aqui, conversou de fato sobre o imóvel que procura. Só a conversa real é retomada pelo nudge.',
        },
      },
      ['texto', 'conversaReal'],
    ),
    executar: async (a, ctx) => {
      const reservado = await recusaPorAssuntoReservado(ctx, texto(a, 'texto') ?? '');
      if (reservado) return reservado;
      // Na conversa conduzida, a conversa real sai das respostas registradas, e não do agente.
      if (ctx.atendimento) {
        const recusa = validarTextoDoModelo(ctx.atendimento.definicao.validadores, texto(a, 'texto') ?? '');
        if (recusa) return recusa;
        return responder(ctx.db, ctx.turno, { texto: texto(a, 'texto') ?? '' }, ctx.relogio);
      }
      const categoria = texto(a, 'categoria');
      const conversaReal = booleano(a, 'conversaReal');
      return responder(
        ctx.db,
        ctx.turno,
        {
          texto: texto(a, 'texto') ?? '',
          ...(categoria && CATEGORIAS.includes(categoria) ? { categoria } : {}),
          ...(conversaReal !== undefined ? { conversaReal } : {}),
        },
        ctx.relogio,
      );
    },
  },
  {
    nome: 'registrarResposta',
    descricao:
      'Registra o que o lead respondeu a um objetivo do atendimento, o da vez ou um pendente que ele adiantou. Devolve o próximo objetivo ou a passagem devida. Chame antes de responder, e não na mesma ida de responder.',
    parametros: schema(
      {
        objetivo: { type: 'string', description: 'A chave do objetivo, como vem no contexto.' },
        valor: {
          type: 'string',
          description:
            'Se o objetivo tem opções, o valor de uma delas. Sem opções, o que o lead disse, em poucas palavras.',
        },
      },
      ['objetivo', 'valor'],
    ),
    executar: async (a, ctx) => {
      const modelo = ctx.atendimento;
      if (!modelo || !ctx.produtoAtivoId) return SEM_ATENDIMENTO;
      const produtoId = ctx.produtoAtivoId;
      const chave = texto(a, 'objetivo', true)!;
      const valor = texto(a, 'valor', true)!;
      return comoDonoDo(ctx, (tx) =>
        registrarRespostaDoLead(
          tx,
          { conversaId: ctx.conversaId, leadId: ctx.leadId, produtoId, chave, valor },
          modelo,
          ctx.relogio,
        ),
      );
    },
  },
  {
    nome: 'encerrarConversa',
    descricao:
      'O lead pediu para não receber mais mensagens. O sistema envia uma pergunta de confirmação; a conversa só é encerrada quando ele confirma.',
    parametros: schema({ motivo: { type: 'string', enum: ['opt_out'] } }, ['motivo']),
    executar: (a, ctx) =>
      encerrarConversa(ctx.db, ctx.turno, { motivo: texto(a, 'motivo', true) as 'opt_out' }, ctx.relogio),
  },
  {
    nome: 'definirPerfilComprador',
    descricao:
      'Define a persona do lead (personaDoLead), pelo código de uma das personas do contexto, a partir do que ele contou. Chame de novo se a conversa mostrar outra.',
    parametros: schema(
      { perfil: { type: 'string', description: 'Código de uma persona do produto ativo.' }, produtoId: PRODUTO_ID },
      ['perfil'],
    ),
    executar: async (a, ctx) => {
      const produto = await produtoDe(a, ctx);
      if ('recusa' in produto) return produto.recusa;
      const { produtoId } = produto;
      const perfil = texto(a, 'perfil', true)!;
      return comoDonoDo(ctx, (tx) =>
        definirPerfilComprador(tx, { leadId: ctx.leadId, produtoId, perfil }, ctx.relogio),
      );
    },
  },
  {
    nome: 'enviarMidia',
    descricao: 'Envia ao lead uma mídia do produto ativo (planta, foto, vídeo).',
    parametros: schema({ midiaId: { type: 'string' } }, ['midiaId']),
    executar: (a, ctx) => enviarMidia(ctx.db, ctx.turno, { midiaId: texto(a, 'midiaId', true)! }, ctx.relogio),
  },
  {
    nome: 'consultarProduto',
    descricao:
      'Consulta um tema do produto, entre os temas listados no contexto. Item com semResposta não tem resposta aprovada: não improvise, diga que é tratado na próxima etapa do atendimento e siga a qualificação. Para o preço de uma planta, informe planta no lugar do tema: a resposta traz o valor que vale para o lead, ou o que falta saber dele antes do preço. Siga a orientação dela.',
    parametros: schema({
      tema: { type: 'string', description: 'Um dos temas do produto.' },
      planta: { type: 'string', description: 'Nome de uma das plantas do produto, para consultar o preço dela.' },
      produtoId: PRODUTO_ID,
    }),
    executar: async (a, ctx) => {
      const produto = await produtoDe(a, ctx);
      if ('recusa' in produto) return produto.recusa;
      const { produtoId } = produto;
      // Na conversa conduzida, o preço por planta não é dado pelo agente: a troca dele é da conduta antiga.
      const planta = ctx.atendimento ? undefined : texto(a, 'planta');
      if (planta) {
        return consultarPrecoPlanta(ctx.db.cliente(CTX_AGENTE), { produtoId, leadId: ctx.leadId, planta }, ctx.relogio);
      }
      return consultarProduto(ctx.db.cliente(CTX_AGENTE), {
        produtoId,
        tema: texto(a, 'tema', true)!,
        leadId: ctx.leadId,
      });
    },
  },
  {
    nome: 'buscarProdutos',
    descricao:
      'Busca até 3 outros empreendimentos para o lead, só os que ele pode atender e que podem ser indicados nesta conversa. Use quando o produto não servir ou quando ele pedir mais opções. Sem produto a indicar, a resposta diz o que fazer.',
    parametros: schema({
      regiao: { type: 'string' },
      finalidade: { type: 'string', enum: ['morar', 'investir', 'base_na_cidade', 'uso_misto'] },
      dormitorios: { type: 'integer' },
    }),
    executar: (a, ctx) => {
      const filtros = {
        ...(texto(a, 'regiao') ? { regiao: texto(a, 'regiao')! } : {}),
        ...(texto(a, 'finalidade') ? { finalidade: texto(a, 'finalidade') as 'morar' } : {}),
        ...(inteiro(a, 'dormitorios') !== undefined ? { dormitorios: inteiro(a, 'dormitorios')! } : {}),
      };
      // Escreve: sem produto a indicar, o lead fica marcado para a equipe na mesma transação (A37).
      return comoDonoDo(ctx, (tx) =>
        buscarIndicacoes(tx, { conversaId: ctx.conversaId, leadId: ctx.leadId, filtros }, ctx.relogio),
      );
    },
  },
  {
    nome: 'obterJanelaVisitas',
    descricao: 'Horários livres para visita ou reunião, agrupados por dia, no fuso do produto.',
    parametros: schema({ produtoId: PRODUTO_ID }),
    executar: async (a, ctx) => {
      const produto = await produtoDe(a, ctx);
      if ('recusa' in produto) return produto.recusa;
      const { produtoId } = produto;
      return obterJanelaVisitas(ctx.db.cliente(CTX_AGENTE), produtoId, ctx.relogio);
    },
  },
  {
    nome: 'agendarVisita',
    descricao:
      'Agenda a visita num dos horários devolvidos por obterJanelaVisitas. Confirme antes o nome completo do lead.',
    parametros: schema(
      {
        horario: { type: 'string', description: 'Um dos horários de obterJanelaVisitas, em ISO 8601.' },
        nomeCompleto: { type: 'string' },
        produtoId: PRODUTO_ID,
      },
      ['horario', 'nomeCompleto'],
    ),
    executar: async (a, ctx) => {
      const produto = await produtoDe(a, ctx);
      if ('recusa' in produto) return produto.recusa;
      const { produtoId } = produto;
      const horario = data(a, 'horario')!;
      const nomeCompleto = texto(a, 'nomeCompleto', true)!;
      return comoDonoDo(ctx, (tx) =>
        agendarVisita(
          tx,
          { leadId: ctx.leadId, conversaId: ctx.conversaId, produtoId, horario, nomeCompleto },
          ctx.relogio,
        ),
      );
    },
  },
  {
    nome: 'registrarQualificacao',
    descricao:
      'Registra o que o lead contou, assim que aparecer: dados do perfil e a ficha para o especialista. Nenhum campo é obrigatório. Devolve o status, os campos que faltam e o requisito que não bateu, com requisitoContornavel quando ele ainda aceita contorno. Se um dado novo apagou a marcação de interesse em algum produto, devolve também marcacaoRemovida, com o que falta em cada um e se há visita mantida.',
    parametros: schema({
      produtoId: PRODUTO_ID,
      finalidade: { type: 'string', enum: ['morar', 'investir', 'base_na_cidade', 'uso_misto'] },
      usoPretendido: { type: 'string', enum: ['moradia', 'locacao_tradicional', 'locacao_temporada'] },
      paraQuem: { type: 'string' },
      motivacao: { type: 'string' },
      situacaoMoradia: { type: 'string' },
      regioes: { type: 'array', items: { type: 'string' } },
      rendaMensal: { type: 'number', description: 'Renda familiar mensal em reais, quando o lead disser um valor.' },
      rendaSalariosMinimos: {
        type: 'number',
        description: 'Renda familiar em salários mínimos, quando o lead disser assim.',
      },
      faixaRenda: {
        type: 'string',
        description:
          'Código de uma das faixas de renda do produto, quando o lead responder por faixa ou preferir não informar.',
      },
      prazoMeses: { type: 'integer', description: 'Em quantos meses quer comprar ou se mudar.' },
      formaPagamento: { type: 'string', enum: ['a_vista', 'financiado', 'a_definir'] },
      fgtsOuEntrada: { type: 'string' },
      quemDecideJunto: { type: 'string' },
      financiamento: { type: 'string' },
      possuiImovel: { type: 'boolean', description: 'Se o lead ou a família tem imóvel próprio, quando ele disser.' },
      semContorno: {
        type: 'array',
        items: { type: 'string', enum: [...REQUISITOS_QUALIFICACAO] },
        description:
          'Requisitos contornáveis que não bateram e que o lead disse não ter como contornar (por exemplo, não tem com quem compor a renda). Desqualifica o lead neste produto.',
      },
      objecoes: { type: 'array', items: { type: 'string' } },
      tipologiaInteresse: { type: 'string', description: 'Nome da tipologia.' },
      nivelIntencao: { type: 'string', enum: ['alto', 'medio', 'baixo'] },
      valoriza: { type: 'string' },
      pontosVerificar: { type: 'array', items: { type: 'string' } },
      abordagemSugerida: { type: 'string' },
      resumo: { type: 'string', description: 'Resumo curto da conversa para o especialista.' },
      extras: { type: 'object', description: 'Os camposHandoffExtras da persona, como texto.' },
    }),
    executar: async (a, ctx) => {
      const produto = await produtoDe(a, ctx);
      if ('recusa' in produto) return produto.recusa;
      const { produtoId } = produto;
      const dados: DadosLeadInformados = {};
      const copiar = (k: keyof DadosLeadInformados, v: unknown) => {
        if (v !== undefined) (dados as Record<string, unknown>)[k] = v;
      };
      for (const k of ['finalidade', 'usoPretendido', 'paraQuem', 'motivacao', 'situacaoMoradia'] as const)
        copiar(k, texto(a, k));
      for (const k of ['formaPagamento', 'fgtsOuEntrada', 'quemDecideJunto', 'financiamento'] as const)
        copiar(k, texto(a, k));
      copiar('regioes', textos(a, 'regioes'));
      copiar('prazoMeses', inteiro(a, 'prazoMeses'));
      copiar('possuiImovel', booleano(a, 'possuiImovel'));
      const ficha: FichaProduto = {
        ...(textos(a, 'objecoes') ? { objecoes: textos(a, 'objecoes')! } : {}),
        ...(texto(a, 'tipologiaInteresse') ? { tipologiaInteresse: texto(a, 'tipologiaInteresse')! } : {}),
        ...(texto(a, 'nivelIntencao') ? { nivelIntencao: texto(a, 'nivelIntencao') as 'alto' } : {}),
        ...(texto(a, 'valoriza') ? { valoriza: texto(a, 'valoriza')! } : {}),
        ...(textos(a, 'pontosVerificar') ? { pontosVerificar: textos(a, 'pontosVerificar')! } : {}),
        ...(texto(a, 'abordagemSugerida') ? { abordagemSugerida: texto(a, 'abordagemSugerida')! } : {}),
        ...(texto(a, 'resumo') ? { resumo: texto(a, 'resumo')! } : {}),
        ...(objetoDeTextos(a, 'extras') ? { extras: objetoDeTextos(a, 'extras')! } : {}),
      };
      // A renda vale como o lead a disse (A29): um valor, em salários mínimos ou uma faixa do produto.
      const rendaMensal = numero(a, 'rendaMensal');
      const rendaSm = numero(a, 'rendaSalariosMinimos');
      if (rendaMensal !== undefined) Object.assign(dados, rendaInformada({ reais: rendaMensal }));
      else if (rendaSm !== undefined) Object.assign(dados, rendaInformada({ salariosMinimos: rendaSm }));
      const codigoFaixa = rendaMensal === undefined && rendaSm === undefined ? texto(a, 'faixaRenda') : undefined;
      const semContorno = textos(a, 'semContorno');
      if (semContorno?.some((r) => !(REQUISITOS_QUALIFICACAO as readonly string[]).includes(r))) {
        throw new ErroArgumento(`semContorno: use ${REQUISITOS_QUALIFICACAO.join(', ')}`);
      }
      return comoDonoDo(ctx, async (tx) => {
        if (codigoFaixa) {
          const faixa = await faixaDeRenda(tx, produtoId, codigoFaixa);
          if (!faixa)
            return {
              ok: false,
              codigo: 'parametro_invalido',
              orientacao: 'faixaRenda: use um dos códigos do produto.',
            };
          Object.assign(dados, { ...faixa, renda: null });
        }
        if (produtoId !== ctx.produtoAtivoId) {
          if (!(await definirProdutoAtivo(tx, { conversaId: ctx.conversaId, produtoId }, ctx.relogio))) {
            return { ok: false, codigo: 'parametro_invalido', orientacao: 'Este produto não está disponível.' };
          }
        }
        const { qualificacoes } = await gravarDadosLead(
          tx,
          {
            leadId: ctx.leadId,
            produtoId,
            dados,
            ...(semContorno ? { semContorno: semContorno as RequisitoQualificacao[] } : {}),
          },
          ctx.relogio,
        );
        const q = qualificacoes[produtoId]!;
        // Na passagem para desqualificado, o lead sem produto a indicar já fica marcado para a
        // equipe, sem depender de o modelo chamar a busca (A37). Vem antes da ficha: os dados do
        // lead já estão gravados, e a ficha recusada não desfaz a desqualificação.
        const semProdutoAIndicar =
          q.desqualificouAgora &&
          (await marcarSeNaoHaIndicacao(tx, { conversaId: ctx.conversaId, leadId: ctx.leadId }, ctx.relogio));
        const r = await registrarFicha(tx, { leadId: ctx.leadId, produtoId, ficha }, ctx.relogio);
        if (!r.ok) return r;
        const removidas = await marcacoesRemovidas(tx, ctx, qualificacoes);
        // O enquadramento (A21) fica na ficha do especialista: não volta ao modelo.
        return {
          ok: true,
          status: q.status,
          camposFaltando: q.compatibilidade.camposFaltando,
          requisitoNaoAtendido: q.compatibilidade.requisitoNaoAtendido,
          requisitoContornavel: q.compatibilidade.contornavel,
          ...(removidas.length ? { marcacaoRemovida: removidas } : {}),
          // A renda é o que o preço de uma planta espera (A29): sem o aviso, o modelo registra e segue
          // perguntando, e o lead que deu a informação fica sem o valor.
          ...(semProdutoAIndicar
            ? { semProdutoAIndicar: true, orientacao: ORIENTACAO_INDICACAO.desqualificado }
            : rendaMensal !== undefined || rendaSm !== undefined || codigoFaixa
              ? {
                  orientacao:
                    'Renda registrada. Se o lead perguntou o preço de uma planta e ainda não recebeu, consulte agora com consultarProduto, informando a planta, e responda.',
                }
              : {}),
        };
      });
    },
  },
  {
    nome: 'marcarQualificado',
    descricao:
      'Marca o interesse real do lead no produto, citando os sinais que observou ("real"), ou volta a qualificação para em andamento quando aparece sinal de curiosidade ("curiosidade").',
    parametros: schema(
      {
        interesse: { type: 'string', enum: ['real', 'curiosidade'] },
        sinais: { type: 'array', items: { type: 'string', enum: SINAIS } },
        produtoId: PRODUTO_ID,
      },
      ['interesse'],
    ),
    executar: async (a, ctx) => {
      const produto = await produtoDe(a, ctx);
      if ('recusa' in produto) return produto.recusa;
      const { produtoId } = produto;
      const tipo = texto(a, 'interesse', true);
      if (tipo !== 'real' && tipo !== 'curiosidade') throw new ErroArgumento('interesse: real ou curiosidade');
      const sinais = (textos(a, 'sinais') ?? []).filter((s) => SINAIS.includes(s)) as never[];
      const r = await comoDonoDo(ctx, (tx) =>
        marcarInteresse(
          tx,
          {
            leadId: ctx.leadId,
            produtoId,
            conversaId: ctx.conversaId,
            interesse: tipo === 'real' ? { tipo, sinais } : { tipo },
          },
          ctx.relogio,
        ),
      );
      if (r.ok) return r;
      if (r.motivo === 'sinais_insuficientes')
        return { ok: false, codigo: 'parametro_invalido', orientacao: r.orientacao };
      return {
        ok: false,
        codigo: 'nao_qualificado',
        orientacao: 'A compatibilidade ainda não está atendida: siga coletando o que falta.',
        camposFaltando: r.compatibilidade.camposFaltando,
        requisitoNaoAtendido: r.compatibilidade.requisitoNaoAtendido,
        requisitoContornavel: r.compatibilidade.contornavel,
      };
    },
  },
  {
    nome: 'transferirParaHumano',
    descricao:
      'Passa a conversa para a equipe e envia ao lead a mensagem que avisa da passagem. pediu_humano só para lead qualificado; reclamacao quando o lead está irritado ou reclamando. Não chame responder para avisar: o aviso é o campo mensagem.',
    parametros: schema(
      {
        motivo: { type: 'string', enum: ['pediu_humano', 'reclamacao'] },
        mensagem: {
          type: 'string',
          description:
            'O que o lead lê na passagem, no tom da conversa: alguém da equipe assume a conversa por aqui, e ele aguarda. Sem prometer prazo.',
        },
      },
      ['motivo', 'mensagem'],
    ),
    executar: async (a, ctx) => {
      const motivo = texto(a, 'motivo', true)!;
      const mensagem = texto(a, 'mensagem', true)!;
      const reservado = await recusaPorAssuntoReservado(ctx, mensagem);
      if (reservado) return reservado;
      if (!ctx.atendimento) return transferirParaHumano(ctx.db, ctx.turno, { motivo, mensagem }, ctx.relogio);
      const { definicao } = ctx.atendimento;
      const recusa = validarTextoDoModelo(definicao.validadores, mensagem);
      if (recusa) return recusa;
      // A passagem que o motor aponta como devida define o motivo, seja qual for o informado.
      const cliente = ctx.db.cliente(CTX_AGENTE);
      const respostas = await lerRespostas(cliente, ctx.conversaId);
      const feitas = await lerPassagensFeitas(cliente, ctx.conversaId);
      const devida = calcularAndamento(definicao, respostas, feitas).passagem?.motivo ?? null;
      // Do agente, só os motivos que a definição descreve por situação: os outros, o motor dispara.
      const motivos = definicao.passagens.filter((p) => p.quando).map((p) => p.motivo);
      return transferirParaHumano(ctx.db, ctx.turno, { motivo, mensagem, modelo: { motivos, devida } }, ctx.relogio);
    },
  },
  {
    nome: 'alterarVisita',
    descricao: 'Remarca ou cancela a visita futura do lead.',
    parametros: schema(
      {
        visitaId: { type: 'string' },
        acao: { type: 'string', enum: ['remarcar', 'cancelar'] },
        novoHorario: {
          type: 'string',
          description: 'Ao remarcar: um dos horários de obterJanelaVisitas, em ISO 8601.',
        },
      },
      ['visitaId', 'acao'],
    ),
    executar: (a, ctx) => {
      const visitaId = texto(a, 'visitaId', true)!;
      const acao = texto(a, 'acao', true);
      if (acao !== 'remarcar' && acao !== 'cancelar') throw new ErroArgumento('acao: remarcar ou cancelar');
      const args: AcaoVisita =
        acao === 'remarcar'
          ? { leadId: ctx.leadId, visitaId, acao: 'remarcar', novoHorario: data(a, 'novoHorario')! }
          : { leadId: ctx.leadId, visitaId, acao: 'cancelar' };
      return comoDonoDo(ctx, (tx) => alterarVisita(tx, args, ctx.relogio));
    },
  },
  {
    nome: 'registrarResultadoVisita',
    descricao: 'Registra o que o lead contou sobre a visita que já passou.',
    parametros: schema(
      {
        visitaId: { type: 'string' },
        resultado: { type: 'string', enum: ['realizada', 'nao_compareceu', 'cancelada', 'nao_informado'] },
        impressao: { type: 'string', enum: ['positiva', 'duvida', 'negativa'] },
        motivo: { type: 'string' },
      },
      ['visitaId', 'resultado'],
    ),
    executar: (a, ctx) => {
      const args = {
        leadId: ctx.leadId,
        visitaId: texto(a, 'visitaId', true)!,
        resultado: texto(a, 'resultado', true) as 'realizada',
        ...(texto(a, 'impressao') ? { impressao: texto(a, 'impressao') as 'positiva' } : {}),
        ...(texto(a, 'motivo') ? { motivo: texto(a, 'motivo')! } : {}),
      };
      return comoDonoDo(ctx, (tx) => registrarResultadoVisita(tx, args, ctx.relogio));
    },
  },
];

export const TOOLS: readonly Tool[] = tools;

/**
 * Na conversa conduzida, duas tools mudam para o modelo: responder não pede conversaReal nem
 * categoria, e a passagem usa os motivos da definição.
 */
function definicoesConduzidas(
  modelo: ModeloDeAtendimento,
  devida: string | null,
): Record<string, Omit<DefinicaoTool, 'nome'>> {
  // O agente escolhe entre os motivos que a definição descreve por situação; a passagem devida entra junto.
  const porSituacao = modelo.definicao.passagens.filter((p) => p.quando).map((p) => p.motivo);
  const motivos = devida && !porSituacao.includes(devida) ? [...porSituacao, devida] : porSituacao;
  return {
    consultarProduto: {
      descricao:
        'Consulta um tema do produto, entre os temas listados no contexto. Item com semResposta não tem resposta aprovada: não improvise. Item com naoDizer traz o limite da resposta: respeite.',
      parametros: schema({ tema: { type: 'string', description: 'Um dos temas do produto.' } }, ['tema']),
    },
    responder: {
      descricao: 'Envia uma mensagem de texto ao lead. É o único jeito de falar com ele.',
      parametros: schema({ texto: { type: 'string', description: 'O texto da mensagem.' } }, ['texto']),
    },
    transferirParaHumano: {
      descricao:
        'Passa a conversa para o especialista e envia ao lead a mensagem que avisa da passagem. Use quando o atendimento traz uma passagem devida e nas situações de "Passagens" do modelo de atendimento. Não chame responder para avisar: o aviso é o campo mensagem.',
      parametros: schema(
        {
          motivo: {
            type: 'string',
            enum: motivos,
            description: 'O motivo da passagem, entre os do modelo de atendimento.',
          },
          mensagem: {
            type: 'string',
            description: 'O que o lead lê na passagem, no tom da conversa, como o modelo de atendimento orienta.',
          },
        },
        ['motivo', 'mensagem'],
      ),
    },
  };
}

/**
 * Definições que o modelo recebe: só as tools habilitadas no turno. Com modelo de atendimento, na
 * versão da conversa conduzida.
 */
export function definicoesDasTools(
  habilitadas: readonly string[],
  atendimento?: ModeloDeAtendimento,
  passagemDevida: string | null = null,
): DefinicaoTool[] {
  const conduzidas = atendimento ? definicoesConduzidas(atendimento, passagemDevida) : {};
  return tools
    .filter((t) => habilitadas.includes(t.nome))
    .map(({ nome, descricao, parametros }) => ({ nome, descricao, parametros, ...conduzidas[nome] }));
}

/** As tools da conversa sem modelo de atendimento. */
export const DEFINICOES_TOOLS: DefinicaoTool[] = definicoesDasTools(
  tools.filter((t) => t.nome !== 'registrarResposta').map((t) => t.nome),
);
