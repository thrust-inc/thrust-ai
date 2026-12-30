// As tools do agente. O modelo preenche só o que o schema mostra; os ids de lead, conversa, turno
// e produto vêm do turno em curso. Toda escrita roda como dono do turno (comoDono), e cada regra
// fica no DOMAIN: aqui só se lê o argumento e se chama a função. Quais tools existem em cada momento
// quem diz é o motor, pela definição do modelo de atendimento.
import {
  CTX_AGENTE,
  agendarVisita,
  alterarVisita,
  calcularAndamento,
  comoDono,
  conferirAssuntosReservados,
  consultarProduto,
  encerrarConversa,
  enviarMidia,
  informouRenda,
  lerSituacao,
  lerRespostas,
  montarOpcoes,
  obterJanelaVisitas,
  registrarRespostaDoLead,
  registrarResultadoVisita,
  responder,
  transferirParaHumano,
  validarTextoDoModelo,
  type Db,
  type AcaoVisita,
  type ErroTool,
  type ModeloDeAtendimento,
  type NomeTool,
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
  produtoAtivoId: string;
  /** O modelo de atendimento que conduz a conversa, já resolvido para o produto. */
  atendimento: ModeloDeAtendimento;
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
const data = (a: Args, k: string, obrigatorio = true): Date | undefined => {
  const v = texto(a, k, obrigatorio);
  if (v === undefined) return undefined;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new ErroArgumento(`${k} deve estar em ISO 8601`);
  return d;
};

const comoDonoDo = <T>(ctx: ContextoTool, fn: (tx: Transacao) => Promise<T>) =>
  comoDono(ctx.db, ctx.turno, ctx.relogio, (tx) => fn(tx));
const schema = (properties: SchemaParametros['properties'], required: string[] = []): SchemaParametros => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

/**
 * Texto que vai ao lead: não toca em assunto reservado do produto e passa pelos validadores do
 * modelo de atendimento. A recusa volta ao agente com o que reescrever.
 */
async function recusaDoTexto(ctx: ContextoTool, textoAoLead: string): Promise<ErroTool | null> {
  const reservado = await conferirAssuntosReservados(ctx.db.cliente(CTX_AGENTE), ctx.produtoAtivoId, textoAoLead);
  if (reservado) {
    return {
      ok: false,
      codigo: 'assunto_reservado',
      orientacao: `A mensagem não foi enviada: "${reservado.termo}" é de um assunto reservado do produto (${reservado.assunto.assunto}), que não vai ao lead. Reescreva sem tocar nesse assunto. ${reservado.assunto.dizer}`,
    };
  }
  return validarTextoDoModelo(ctx.atendimento.definicao.validadores, textoAoLead);
}

const semOpcoes = (motivo: string): ErroTool => ({
  ok: false,
  codigo: 'parametro_invalido',
  orientacao: `A mensagem não foi enviada: ${motivo}. Envie de novo sem opcoesDe, perguntando em texto.`,
});

/** Os motivos de passagem que o agente decide: os que a definição descreve por situação. */
const motivosDoAgente = (modelo: ModeloDeAtendimento) =>
  modelo.definicao.passagens.filter((p) => p.quando).map((p) => p.motivo);

const tools: Tool[] = [
  {
    nome: 'responder',
    descricao: 'Envia uma mensagem de texto ao lead. É o único jeito de falar com ele.',
    parametros: schema(
      {
        texto: { type: 'string', description: 'O texto da mensagem.' },
        opcoesDe: {
          type: 'string',
          description:
            'Opcional: a chave do objetivo que a mensagem pergunta, quando ele tem opções. As opções dele saem com a mensagem, em botões ou lista, e o lead responde tocando. Não escreva as opções no texto.',
        },
      },
      ['texto'],
    ),
    executar: async (a, ctx) => {
      const recusa = await recusaDoTexto(ctx, texto(a, 'texto') ?? '');
      if (recusa) return recusa;
      const chave = texto(a, 'opcoesDe');
      if (!chave) return responder(ctx.db, ctx.turno, { texto: texto(a, 'texto') ?? '' }, ctx.relogio);
      // As opções são as de um objetivo que ainda falta responder: perguntar de novo o que já foi dito não cabe.
      const cliente = ctx.db.cliente(CTX_AGENTE);
      const andamento = calcularAndamento(
        ctx.atendimento.definicao,
        await lerRespostas(cliente, ctx.conversaId),
        await lerSituacao(cliente, ctx.conversaId),
      );
      const objetivo = ctx.atendimento.definicao.objetivos.find((o) => o.chave === chave);
      if (!objetivo || !andamento.pendentes.includes(chave)) {
        return semOpcoes(`"${chave}" não é um objetivo pendente`);
      }
      const montadas = montarOpcoes(objetivo);
      if (!montadas.ok) return semOpcoes(montadas.motivo);
      return responder(ctx.db, ctx.turno, { texto: texto(a, 'texto') ?? '', opcoes: montadas.opcoes }, ctx.relogio);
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
      const chave = texto(a, 'objetivo', true)!;
      const valor = texto(a, 'valor', true)!;
      return comoDonoDo(ctx, (tx) =>
        registrarRespostaDoLead(
          tx,
          { conversaId: ctx.conversaId, leadId: ctx.leadId, produtoId: ctx.produtoAtivoId, chave, valor },
          ctx.atendimento,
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
    nome: 'enviarMidia',
    descricao: 'Envia ao lead uma mídia do produto ativo (planta, foto, vídeo).',
    parametros: schema({ midiaId: { type: 'string' } }, ['midiaId']),
    executar: (a, ctx) => enviarMidia(ctx.db, ctx.turno, { midiaId: texto(a, 'midiaId', true)! }, ctx.relogio),
  },
  {
    nome: 'consultarProduto',
    descricao:
      'Consulta um tema do produto, entre os temas listados no contexto. Item com semResposta não tem resposta aprovada: não improvise. Item com naoDizer traz o limite da resposta: respeite.',
    parametros: schema({ tema: { type: 'string', description: 'Um dos temas do produto.' } }, ['tema']),
    executar: async (a, ctx) => {
      const tema = texto(a, 'tema', true)!;
      const cliente = ctx.db.cliente(CTX_AGENTE);
      // O item do catálogo que depende da renda sai para quem já respondeu o objetivo da renda.
      const respostas = await lerRespostas(cliente, ctx.conversaId);
      return consultarProduto(cliente, {
        produtoId: ctx.produtoAtivoId,
        tema,
        rendaInformada: informouRenda(ctx.atendimento.definicao, respostas),
      });
    },
  },
  {
    nome: 'obterJanelaVisitas',
    descricao: 'Horários livres para visita ou reunião, agrupados por dia, no fuso do produto.',
    parametros: schema({}),
    executar: (_a, ctx) => obterJanelaVisitas(ctx.db.cliente(CTX_AGENTE), ctx.produtoAtivoId, ctx.relogio),
  },
  {
    nome: 'agendarVisita',
    descricao: 'Agenda a visita num dos horários devolvidos por obterJanelaVisitas.',
    parametros: schema(
      {
        horario: { type: 'string', description: 'Um dos horários de obterJanelaVisitas, em ISO 8601.' },
        nomeCompleto: { type: 'string', description: 'O nome completo do lead, se ele já disse.' },
      },
      ['horario'],
    ),
    executar: async (a, ctx) => {
      const horario = data(a, 'horario')!;
      const nomeCompleto = texto(a, 'nomeCompleto') ?? undefined;
      return comoDonoDo(ctx, (tx) =>
        agendarVisita(
          tx,
          { leadId: ctx.leadId, conversaId: ctx.conversaId, produtoId: ctx.produtoAtivoId, horario, nomeCompleto },
          ctx.relogio,
        ),
      );
    },
  },
  {
    nome: 'transferirParaHumano',
    descricao:
      'Passa a conversa para o especialista e envia ao lead a mensagem que avisa da passagem. Use quando o atendimento traz uma passagem devida e nas situações de "Passagens" do modelo de atendimento. Não chame responder para avisar: o aviso é o campo mensagem.',
    // O enum do motivo depende da definição e da passagem devida: é preenchido em definicoesDasTools.
    parametros: schema(
      {
        motivo: { type: 'string', description: 'O motivo da passagem, entre os do modelo de atendimento.' },
        mensagem: {
          type: 'string',
          description: 'O que o lead lê na passagem, no tom da conversa, como o modelo de atendimento orienta.',
        },
      },
      ['motivo', 'mensagem'],
    ),
    executar: async (a, ctx) => {
      const motivo = texto(a, 'motivo', true)!;
      const mensagem = texto(a, 'mensagem', true)!;
      const recusa = await recusaDoTexto(ctx, mensagem);
      if (recusa) return recusa;
      // A passagem que o motor aponta como devida define o motivo, seja qual for o informado.
      const cliente = ctx.db.cliente(CTX_AGENTE);
      const respostas = await lerRespostas(cliente, ctx.conversaId);
      const situacao = await lerSituacao(cliente, ctx.conversaId);
      const devida = calcularAndamento(ctx.atendimento.definicao, respostas, situacao).passagem?.motivo ?? null;
      const motivos = motivosDoAgente(ctx.atendimento);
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
 * Definições que o modelo recebe: só as tools habilitadas no turno. Na passagem, o agente escolhe
 * entre os motivos de situação da definição; a passagem devida entra junto.
 */
export function definicoesDasTools(
  habilitadas: readonly string[],
  atendimento: ModeloDeAtendimento,
  passagemDevida: string | null = null,
): DefinicaoTool[] {
  const porSituacao = motivosDoAgente(atendimento);
  const motivos =
    passagemDevida && !porSituacao.includes(passagemDevida) ? [...porSituacao, passagemDevida] : porSituacao;
  return tools
    .filter((t) => habilitadas.includes(t.nome))
    .map(({ nome, descricao, parametros }) => {
      if (nome !== 'transferirParaHumano') return { nome, descricao, parametros };
      const motivo = { ...parametros.properties.motivo, enum: motivos };
      return { nome, descricao, parametros: { ...parametros, properties: { ...parametros.properties, motivo } } };
    });
}

/** Nomes de todas as tools que o agente tem. */
export const NOMES_DAS_TOOLS: readonly NomeTool[] = tools.map((t) => t.nome);
