// Runtime do agente: roda o laço com o modelo, executa as tools pelo DOMAIN e grava o fim do turno.
// Os tokens de cada ida ao modelo são somados ao Turn assim que a resposta chega, porque já foram pagos.
// Turno perdido ou substituído para tudo sem gravar mais nada. O abort (deploy, prazo) é repassado
// a quem chamou, que decide o fim do Turn.
import {
  andamentoDaConversa,
  calcularPerfil,
  ferramentasDoTurno,
  modeloDaConversa,
  montarContextoConduzido,
  montarContextoTurno,
  ErroTurnoPerdido,
  ErroTurnoSubstituido,
  finalizarTurno,
  obterConsultasConversa,
  obterHistoricoConversa,
  registrarTextoForaDeTool,
  registrarToolCall,
  somarUsoTurno,
  CTX_AGENTE,
  type Db,
  type ModelosDeAtendimento,
  type Relogio,
  type TurnoEmCurso,
} from '@thrust/domain';
import { lerMidiasDoTurno, moderarTurno, type ServicosDeEntrada } from './entrada.ts';
import { entradaDoHistorico, TOOLS_NO_HISTORICO } from './historico.ts';
import type { ItemEntrada, Modelo, Uso } from './modelo.ts';
import { passarPeloPortao, type Verificador } from './portao.ts';
import { definicoesDasTools, ErroArgumento, TOOLS, type ContextoTool } from './tools.ts';
import { INSTRUCOES, instrucoesDoAtendimento, itemContexto, PROMPT_VERSION, versaoDoAtendimento } from './prompt.ts';

/** Teto de idas ao modelo num turno, contra laço infinito. */
export const MAX_PASSOS = 6;

/**
 * O modelo às vezes escreve a resposta como texto, fora de responder, e o lead não recebe nada
 * (A27). Sem ter respondido no turno, ele volta ao modelo uma vez com este aviso.
 */
export const AVISO_TEXTO_SOLTO =
  'O texto acima não foi enviado: o lead só recebe o que passa pela tool responder. Se era para o lead, envie com responder. Se o turno é de silêncio, não chame nada.';

export type DependenciasAgente = {
  db: Db;
  modelo: Modelo;
  relogio: Relogio;
  /**
   * Os modelos de atendimento lidos na subida. O produto que aponta para um deles é conduzido pelo
   * motor; sem modelo, o atendimento é o de sempre.
   */
  modelos?: ModelosDeAtendimento;
  /** Leitura de mídia e Moderation. Sem ela (evals, simulador), o turno vai direto ao agente. */
  entrada?: ServicosDeEntrada;
  /** Lê as respostas do lead no portão de triagem (A46). Sem ele, o que a regra não decide abre o portão. */
  verificador?: Verificador;
  /** Recebe o que deu errado sem derrubar o turno. O worker põe no log do job. */
  avisar?: (aviso: string) => void;
};

export type FimAgente = { status: 'ok' | 'falhou' | 'perdido' | 'substituido' };

const TOOLS_DE_CONSULTA = ['consultarProduto', 'buscarProdutos'];
const CONSULTA_DEPOIS_DA_RESPOSTA = {
  ok: false,
  codigo: 'fora_de_ordem',
  orientacao:
    'Você já respondeu ao lead neste turno, e a consulta precisa vir antes de responder. Não envie outra mensagem para completar ou corrigir a que já foi: encerre o turno. No próximo, consulte primeiro.',
};
const RESPOSTA_JUNTO_DA_CONSULTA = {
  ok: false,
  codigo: 'fora_de_ordem',
  orientacao:
    'Esta mensagem não foi enviada: ela foi escrita junto com uma consulta, antes de você ler o resultado. Leia o resultado da consulta e só então chame responder.',
};

/** A resposta escrita na mesma ida do registro não leu o próximo objetivo. */
const RESPOSTA_JUNTO_DO_REGISTRO = {
  ok: false,
  codigo: 'fora_de_ordem',
  orientacao:
    'Esta mensagem não foi enviada: ela foi escrita junto com registrarResposta, antes de você ler o próximo objetivo. Leia o resultado do registro e só então chame responder.',
};

const SEM_MODELOS: ModelosDeAtendimento = new Map();

/** A passagem para a equipe já leva a mensagem ao lead (A39): outra, depois dela, seria um aviso repetido. */
const RESPOSTA_DEPOIS_DA_PASSAGEM = {
  ok: false,
  codigo: 'fora_de_ordem',
  orientacao:
    'Esta mensagem não foi enviada: a conversa já foi passada para a equipe, e o lead já recebeu o aviso da passagem. Termine o turno sem chamar mais nenhuma tool.',
};

export async function rodarAgente(
  deps: DependenciasAgente,
  turno: TurnoEmCurso,
  opcoes: {
    signal?: AbortSignal;
    /** O lead vai receber alguma coisa neste turno: é a hora do indicador de digitação. */
    aoAtender?: () => void;
  } = {},
): Promise<FimAgente> {
  const { db, modelo, relogio, entrada: servicos, verificador, avisar } = deps;
  const modelos = deps.modelos ?? SEM_MODELOS;
  let promptVersion = PROMPT_VERSION;
  const fim = (status: 'ok' | 'falhou', lastError?: string) =>
    finalizarTurno(db, turno, { status, ...(lastError ? { lastError } : {}) }, relogio).then((gravou): FimAgente => ({
      status: gravou ? status : 'perdido',
    }));
  const somarUso = (uso: Uso) =>
    somarUsoTurno(db, turno.turnId, {
      tokensEntrada: uso.tokensEntrada,
      tokensSaida: uso.tokensSaida,
      tokensCacheLido: uso.tokensCacheLido,
      tokensCacheGravado: uso.tokensCacheGravado,
      modelo: modelo.nome,
      promptVersion,
    });

  try {
    const turn = await db.cliente(CTX_AGENTE).turns.findUniqueOrThrow({ where: { id: turno.turnId } });
    // Áudio e imagem viram texto antes de tudo: o histórico e o contexto já leem a mensagem completa.
    if (servicos) {
      try {
        await lerMidiasDoTurno({ db, relogio, entrada: servicos, avisar }, turno, opcoes);
      } catch (erro) {
        if (erro instanceof ErroTurnoPerdido || erro instanceof ErroTurnoSubstituido || opcoes.signal?.aborted) {
          throw erro;
        }
        // Mídia que não abre não é repetida: o lead recebe o fallback específico.
        const motivo = `mídia: ${erro instanceof Error ? erro.message : String(erro)}`;
        const gravou = await finalizarTurno(
          db,
          turno,
          { status: 'falhou', lastError: motivo, fallback: 'midia' },
          relogio,
        );
        return { status: gravou ? 'falhou' : 'perdido' };
      }
    }
    // O produto com modelo de atendimento é conduzido pelo motor, do começo: não passa pelo portão.
    const conduzido = await modeloDaConversa(db.cliente(CTX_AGENTE), turn.conversaId, modelos);
    if (conduzido) {
      promptVersion = versaoDoAtendimento(conduzido.modelo);
      // Sem portão, o lead vai receber a resposta do agente: é a hora do indicador de digitação.
      if (turn.trigger === 'mensagem_lead') opcoes.aoAtender?.();
    }
    // Duas perguntas fixas antes do agente (A46). Fora do portão, o turno segue direto.
    if (!conduzido && turn.trigger === 'mensagem_lead') {
      const fimDoPortao = await passarPeloPortao({ db, relogio, verificador, avisar }, turno, opcoes);
      if (fimDoPortao !== 'silencio') opcoes.aoAtender?.();
      if (fimDoPortao !== 'agente') return { status: 'ok' };
    }
    // A Moderation classifica o que veio de uma pessoa. Nudge e envio de visita não passam por ela.
    const moderacao =
      servicos && turn.trigger === 'mensagem_lead' ? await moderarTurno({ db, entrada: servicos }, turno, opcoes) : [];

    // O perfil e o contexto são calculados no início do turno e valem para o turno inteiro.
    const montado = conduzido
      ? await montarContextoConduzido(
          db.cliente(CTX_AGENTE),
          { conversaId: turn.conversaId, produtoId: conduzido.produtoId },
          conduzido.modelo,
          relogio.agora(),
          turn,
        )
      : await montarContextoTurno(db.cliente(CTX_AGENTE), turn.conversaId, relogio.agora(), turn);
    const { contexto: contextoBase, leadId, produtoAtivoId } = montado;
    const contexto = moderacao.length > 0 ? { ...contextoBase, moderacao } : contextoBase;
    // Na conversa conduzida, as ferramentas mudam dentro do turno, a cada resposta registrada.
    let habilitadas: readonly string[] = 'ferramentas' in montado ? montado.ferramentas : montado.perfil.tools;
    const devidaNoInicio = 'ferramentas' in montado ? (montado.contexto.atendimento.passagem?.motivo ?? null) : null;
    let tools = definicoesDasTools(habilitadas, conduzido?.modelo, devidaNoInicio);
    const instrucoes = conduzido ? instrucoesDoAtendimento(conduzido.modelo) : INSTRUCOES;
    const ctx: ContextoTool = {
      db,
      relogio,
      turno,
      conversaId: turn.conversaId,
      leadId,
      produtoAtivoId,
      ...(conduzido ? { atendimento: conduzido.modelo } : {}),
    };
    const mensagens = await obterHistoricoConversa(db, turn.conversaId);
    const consultas = await obterConsultasConversa(db, turn.conversaId, {
      tools: TOOLS_NO_HISTORICO,
      excetoTurnId: turn.id,
      ...(mensagens[0] ? { desde: mensagens[0].data } : {}),
    });
    const entrada: ItemEntrada[] = [...entradaDoHistorico(mensagens, consultas), itemContexto(contexto)];

    let respondeu = false;
    let passou = false;
    let insistiu = false;
    for (let passo = 0; passo < MAX_PASSOS; passo++) {
      const resposta = await modelo.gerar({ instrucoes, entrada, tools }, opcoes);
      await somarUso(resposta.uso);
      if (resposta.texto) await registrarTextoForaDeTool(db, turno, resposta.texto, relogio);
      if (resposta.chamadas.length === 0) {
        if (!resposta.texto || respondeu || insistiu) return await fim('ok');
        insistiu = true;
        entrada.push({ tipo: 'mensagem', papel: 'assistant', texto: resposta.texto });
        entrada.push({ tipo: 'mensagem', papel: 'developer', texto: AVISO_TEXTO_SOLTO });
        continue;
      }

      // A consulta vem antes da resposta. Resposta escrita na mesma ida da consulta não leu o
      // resultado, e consulta feita depois de responder levava a uma segunda mensagem, que às vezes
      // corrigia a primeira.
      const consultaNaIda = resposta.chamadas.some((c) => TOOLS_DE_CONSULTA.includes(c.nome));
      const registroNaIda = resposta.chamadas.some((c) => c.nome === 'registrarResposta');
      for (const chamada of resposta.chamadas) {
        entrada.push({ tipo: 'chamada', ...chamada });
        const args = lerArgumentos(chamada.argumentos);
        const consulta = TOOLS_DE_CONSULTA.includes(chamada.nome);
        const resultado =
          consulta && respondeu
            ? CONSULTA_DEPOIS_DA_RESPOSTA
            : chamada.nome === 'responder' && passou
              ? RESPOSTA_DEPOIS_DA_PASSAGEM
              : chamada.nome === 'responder' && consultaNaIda
                ? RESPOSTA_JUNTO_DA_CONSULTA
                : chamada.nome === 'responder' && registroNaIda
                  ? RESPOSTA_JUNTO_DO_REGISTRO
                  : await guard(chamada.nome, args, habilitadas, ctx);
        await registrarToolCall(
          db,
          turno,
          { callId: chamada.callId, tool: chamada.nome, args: args ?? chamada.argumentos, result: resultado },
          relogio,
        );
        const ok = (resultado as { ok?: unknown }).ok === true;
        if (chamada.nome === 'responder' && ok) respondeu = true;
        // O aviso da passagem é a resposta do turno.
        if (chamada.nome === 'transferirParaHumano' && ok) passou = respondeu = true;
        // O registro muda o andamento: as ferramentas da próxima chamada já são as novas.
        if (conduzido && chamada.nome === 'registrarResposta' && ok) {
          const cliente = db.cliente(CTX_AGENTE);
          const andamento = await andamentoDaConversa(cliente, turn.conversaId, modelos);
          if (andamento) {
            const perfil = await calcularPerfil(cliente, turn.conversaId, relogio.agora());
            habilitadas = ferramentasDoTurno(andamento, perfil);
            tools = definicoesDasTools(habilitadas, conduzido.modelo, andamento.passagem?.motivo ?? null);
          }
        }
        entrada.push({ tipo: 'resultado', callId: chamada.callId, saida: JSON.stringify(resultado) });
      }
    }
    return await fim('falhou', `o modelo passou de ${MAX_PASSOS} passos`);
  } catch (erro) {
    if (erro instanceof ErroTurnoPerdido) return { status: 'perdido' };
    if (erro instanceof ErroTurnoSubstituido) return { status: 'substituido' };
    if (opcoes.signal?.aborted) throw erro;
    return fim('falhou', erro instanceof Error ? erro.message : String(erro));
  }
}

const invalido = (orientacao: string) => ({ ok: false, codigo: 'parametro_invalido', orientacao });

/**
 * GUARD: toda chamada passa por aqui antes do DOMAIN. Tool desconhecida, fora do perfil do turno ou
 * com argumento do tipo errado volta como parametro_invalido; o resto das regras é do DOMAIN.
 */
async function guard(
  nome: string,
  args: Record<string, unknown> | null,
  habilitadas: readonly string[],
  ctx: ContextoTool,
) {
  const tool = TOOLS.find((t) => t.nome === nome);
  if (!tool) return invalido('Essa tool não existe.');
  if (!habilitadas.includes(nome)) return invalido('Essa tool não está disponível neste momento do atendimento.');
  if (!args) return invalido('Os argumentos precisam ser um objeto JSON.');
  try {
    return await tool.executar(args, ctx);
  } catch (erro) {
    if (erro instanceof ErroArgumento) return invalido(erro.message);
    throw erro;
  }
}

function lerArgumentos(json: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(json);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
