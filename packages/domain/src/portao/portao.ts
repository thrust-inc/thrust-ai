// Portão de triagem (A46), na conversa: o que o turno lê antes de decidir e o que ele grava depois.
// Roda depois da leitura das mídias e antes do agente, só em turno de mensagem do lead. A chamada ao
// verificador fica entre as duas transações, no pacote agent.
import { CTX_AGENTE, type Db, type Relogio, type Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { substituirSeChegouNova } from '../conversas/index.ts';
import { marcarConversaReal } from '../efeitos/index.ts';
import type { EtapaPortao, MotivoAberturaPortao } from '../generated/prisma/enums.ts';
import { enfileirarEnvio, validarEnvio } from '../saida/index.ts';
import { comoDono, encerrarTurno, ErroTurnoSubstituido, type TurnoDono, type TurnoEmCurso } from '../turnos/index.ts';
import { decidirPortao, TENTATIVAS_DO_PORTAO, type LeituraPortao } from './decidir.ts';
import { ehMensagemVazia, lerNomePorRegra, nomeConferido, nomeDoPerfil } from './regras.ts';
import { TEXTOS_PORTAO } from './textos.ts';

/** O que o verificador recebe. */
export type PedidoPortao = {
  etapa: Exclude<EtapaPortao, 'aberto'>;
  /** A pergunta do produto: a enviada ou, se ainda não saiu nenhuma, a que seria feita. */
  pergunta: string;
  nomeOferecido: string | null;
  /** As mensagens do lead que dizem alguma coisa, na ordem. */
  textos: string[];
};

export type ConsultaPortao = {
  pedido: PedidoPortao;
  /** A leitura, quando a regra decide sozinha. Nula: quem lê é o verificador. */
  porRegra: LeituraPortao | null;
};

/** Mensagens do lead que o portão lê num turno, e quanto de cada uma. */
const LIMITE_MENSAGENS = 10;
const LIMITE_CARACTERES = 1000;

const NAO_RESPONDEU: LeituraPortao = { resultado: 'nao_respondeu', respondeuTambem: false, nome: null };

const lerConversa = (tx: Transacao, id: string) =>
  tx.conversas.findUniqueOrThrow({
    where: { id },
    include: {
      lead: { select: { nomePerfil: true, nomePreferido: true } },
      waAccount: { select: { portao: true, perguntaPortao: true } },
      produtoAtivo: { select: { nome: true, portao: true, perguntaPortao: true, mensagensProntas: true } },
      atribuicaoAtiva: { select: { anuncio: { select: { mensagemPronta: true } } } },
    },
  });
type ConversaDoPortao = Awaited<ReturnType<typeof lerConversa>>;

/** A pergunta de quem tem a chave: o produto ativo ou, sem ele, o número. Nula com a chave desligada. */
function perguntaAFazer(c: ConversaDoPortao): string | null {
  const chave = c.produtoAtivo ?? c.waAccount;
  return chave.portao ? chave.perguntaPortao : null;
}

/** A conversa ainda depende do portão. Não grava nada: quem abre a que está fora dele é lerPortao. */
export async function estaNoPortao(tx: Transacao, conversaId: string): Promise<boolean> {
  const c = await lerConversa(tx, conversaId);
  return c.etapaPortao === 'pendente' ? perguntaAFazer(c) !== null : c.etapaPortao !== 'aberto';
}

/**
 * Começo do portão no turno. Nulo quando ele não vale e o agente segue: turno que o lead não iniciou,
 * portão aberto ou chave desligada, que abre a conversa de vez no primeiro turno dela.
 */
export async function lerPortao(db: Db, turno: TurnoEmCurso, relogio: Relogio): Promise<ConsultaPortao | null> {
  return comoDono(db, turno, relogio, async (tx, turn, agora) => {
    if (turn.trigger !== 'mensagem_lead') return null;
    const c = await lerConversa(tx, turn.conversaId);
    if (c.etapaPortao === 'aberto') return null;
    // Pendente é a conversa que ninguém atendeu ainda, ou a que voltou por um anúncio novo no meio do
    // portão. A que o agente ou a equipe já atendeu é da versão anterior, criada durante o deploy.
    const decidir = c.etapaPortao === 'pendente';
    if (decidir && (perguntaAFazer(c) === null || (await jaAtendida(tx, c.id)))) {
      await tx.conversas.update({ where: { id: c.id }, data: { etapaPortao: 'aberto', updatedAt: agora } });
      return null;
    }
    const prontas = [c.atribuicaoAtiva?.anuncio.mensagemPronta, ...(c.produtoAtivo?.mensagensProntas ?? [])].filter(
      (m): m is string => !!m,
    );
    const oferecido = c.etapaPortao === 'nome' ? c.nomeOferecidoPortao : null;
    // "👍" e "sim" confirmam o nome oferecido, e por isso são lidos antes de virar mensagem vazia.
    const textos = (await mensagensDoLead(tx, turn)).filter(
      (t) => lerNomePorRegra(t, oferecido) !== null || !ehMensagemVazia(t, prontas),
    );
    const pergunta = c.perguntaPortao ?? perguntaAFazer(c) ?? '';
    const pedido: PedidoPortao = { etapa: c.etapaPortao, pergunta, nomeOferecido: oferecido, textos };
    return { pedido, porRegra: lerPorRegra(pedido) };
  });
}

const jaAtendida = async (tx: Transacao, conversaId: string) =>
  (await tx.mensagens.count({ where: { conversaId, origem: { in: ['agente', 'humano'] } } })) > 0;

function lerPorRegra({ etapa, textos, nomeOferecido }: PedidoPortao): LeituraPortao | null {
  if (textos.length === 0) return NAO_RESPONDEU;
  const nome = textos.length === 1 ? lerNomePorRegra(textos[0]!, nomeOferecido) : null;
  return nome ? { ...NAO_RESPONDEU, resultado: etapa === 'nome' ? 'respondeu' : 'nao_respondeu', nome } : null;
}

/**
 * O que o lead disse desde a última mensagem nossa, mais o que é deste turno: o turno substituído não
 * respondeu, e as mensagens dele não podem se perder.
 */
async function mensagensDoLead(tx: Transacao, turn: TurnoDono): Promise<string[]> {
  const ultimaNossa = await tx.mensagens.findFirst({
    where: { conversaId: turn.conversaId, direcao: 'saida', interna: false },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { createdAt: true },
  });
  const linhas = await tx.mensagens.findMany({
    where: {
      conversaId: turn.conversaId,
      direcao: 'entrada',
      origem: 'lead',
      OR: [{ turnId: turn.id }, ultimaNossa ? { createdAt: { gte: ultimaNossa.createdAt } } : {}],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: LIMITE_MENSAGENS,
    select: { texto: true, dataWhatsapp: true, createdAt: true },
  });
  const quando = (m: (typeof linhas)[number]) => (m.dataWhatsapp ?? m.createdAt).getTime();
  return linhas
    .reverse()
    .sort((a, b) => quando(a) - quando(b))
    .map((m) => (m.texto ?? '').slice(0, LIMITE_CARACTERES));
}

/** Tokens do verificador no turno. Como os do agente, são somados mesmo que o turno se perca depois. */
export async function somarUsoPortao(
  db: Db,
  turnId: string,
  uso: { tokensEntrada: number; tokensSaida: number; modelo: string },
): Promise<void> {
  await db.cliente(CTX_AGENTE).$executeRaw`
    UPDATE "Turns"
       SET "tokensPortaoEntrada" = COALESCE("tokensPortaoEntrada", 0) + ${uso.tokensEntrada}::int,
           "tokensPortaoSaida" = COALESCE("tokensPortaoSaida", 0) + ${uso.tokensSaida}::int,
           "modeloPortao" = ${uso.modelo}
     WHERE id = ${turnId}::uuid`;
}

/** `agente`: o portão está aberto e o turno continua. Os outros dois terminam o turno aqui. */
export type FimDoPortao = 'agente' | 'respondeu' | 'silencio';

/**
 * Decide e grava o resultado numa transação só: etapa, respostas, mensagem, auditoria e fim do turno.
 * Um turno que cai antes disso roda de novo sem repetir a pergunta. `leitura` nula é a falha do
 * verificador. Lança ErroTurnoSubstituido se o lead escreveu de novo e ainda há o que perguntar.
 */
export async function aplicarPortao(
  db: Db,
  turno: TurnoEmCurso,
  pedido: PedidoPortao,
  leitura: LeituraPortao | null,
  relogio: Relogio,
): Promise<FimDoPortao> {
  const fim = await comoDono(db, turno, relogio, async (tx, turn, agora) => {
    const c = await lerConversa(tx, turn.conversaId);
    // A equipe pode ter assumido ou liberado a conversa enquanto o verificador lia.
    if (c.status === 'com_humano') {
      await encerrarTurno(tx, turn, { status: 'ok' }, agora);
      return 'silencio' as const;
    }
    if (c.etapaPortao === 'aberto') return 'agente' as const;

    const nome = leitura && nomeConferido(leitura.nome, pedido.textos, pedido.nomeOferecido);
    const decisao = decidirPortao(
      {
        etapa: c.etapaPortao,
        resposta: c.respostaPortao,
        nome: c.lead.nomePreferido,
        tentativas: c.tentativasPortao,
      },
      leitura && { ...leitura, nome },
      pedido.textos.join('\n'),
    );
    const evento = (tipo: string, dados: Record<string, string> = {}) =>
      registrarEvento(
        tx,
        {
          tipo,
          entidade: 'Conversas',
          entidadeId: c.id,
          ator: 'sistema',
          dados: { etapa: c.etapaPortao, turnId: turn.id, ...dados },
        },
        relogio,
      );
    const gravar = async (data: Parameters<typeof tx.conversas.update>[0]['data']) => {
      await tx.conversas.update({
        where: { id: c.id },
        data: { respostaPortao: decisao.resposta, ...data, updatedAt: agora },
      });
      if (decisao.nome !== c.lead.nomePreferido) {
        await tx.leads.update({ where: { id: c.leadId }, data: { nomePreferido: decisao.nome, updatedAt: agora } });
      }
    };

    if (decisao.acao === 'abrir') {
      if (decisao.motivo === 'verificador_falhou') await evento('portao_verificador_falhou');
      await gravar(aberturaDoPortao(decisao.motivo, agora));
      await evento('portao_aberto', { motivo: decisao.motivo });
      if (decisao.motivo === 'respondeu') await marcarConversaReal(tx, c.id, relogio);
      return 'agente' as const;
    }
    if (decisao.acao === 'silenciar') {
      await gravar({ tentativasPortao: TENTATIVAS_DO_PORTAO });
      await evento('portao_silencio');
      await encerrarTurno(tx, turn, { status: 'ok' }, agora);
      return 'silencio' as const;
    }

    if (await substituirSeChegouNova(tx, turn, agora)) return 'substituido' as const;
    if (!validarEnvio(c, 'lead', agora).ok) {
      await encerrarTurno(tx, turn, { status: 'ok' }, agora);
      return 'silencio' as const;
    }
    let texto: string;
    if (decisao.acao === 'reformular') {
      texto = c.etapaPortao === 'nome' ? TEXTOS_PORTAO.nomeDeNovo : TEXTOS_PORTAO.perguntaDeNovo(pedido.pergunta);
      await gravar({ tentativasPortao: 1 });
      await evento('portao_reformulada');
    } else {
      const oferecido = decisao.etapa === 'nome' ? nomeDoPerfil(c.lead.nomePerfil) : null;
      texto =
        decisao.etapa === 'nome'
          ? TEXTOS_PORTAO.nome(oferecido)
          : TEXTOS_PORTAO.pergunta({
              pergunta: pedido.pergunta,
              produto: c.produtoAtivo?.nome ?? null,
              nome: decisao.nome,
            });
      await gravar({
        etapaPortao: decisao.etapa,
        tentativasPortao: 0,
        nomeOferecidoPortao: oferecido,
        // Só a pergunta que saiu: o agente a recebe como já feita ao lead.
        ...(decisao.etapa === 'pergunta' ? { perguntaPortao: pedido.pergunta } : {}),
      });
      await evento('portao_pergunta_enviada', { pergunta: decisao.etapa });
    }
    const m = await tx.mensagens.create({
      data: {
        conversaId: c.id,
        turnId: turn.id,
        direcao: 'saida',
        origem: 'sistema',
        texto,
        status: 'pendente',
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true },
    });
    await enfileirarEnvio(tx, m.id);
    await encerrarTurno(tx, turn, { status: 'ok' }, agora);
    return 'respondeu' as const;
  });
  if (fim === 'substituido') throw new ErroTurnoSubstituido(turno.turnId);
  return fim;
}

/** O que muda na conversa quando o portão abre. A marca de conversa real é gravada à parte. */
export const aberturaDoPortao = (motivo: MotivoAberturaPortao, agora: Date) => ({
  etapaPortao: 'aberto' as const,
  tentativasPortao: 0,
  motivoAberturaPortao: motivo,
  dataAberturaPortao: agora,
});
