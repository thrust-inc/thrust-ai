// Runtime do agente: roda o laço com o modelo, executa as tools pelo DOMAIN e grava o fim do turno.
// Os tokens de cada ida ao modelo são somados ao Turn assim que a resposta chega, porque já foram pagos.
// Turno perdido ou substituído para tudo sem gravar mais nada. O abort (deploy, prazo) é repassado
// a quem chamou, que decide o fim do Turn.
import {
  montarContextoTurno,
  ErroTurnoPerdido,
  ErroTurnoSubstituido,
  finalizarTurno,
  obterHistoricoConversa,
  registrarTextoForaDeTool,
  registrarToolCall,
  somarUsoTurno,
  CTX_AGENTE,
  type Db,
  type MensagemHistorico,
  type Relogio,
  type TurnoEmCurso,
} from '@thrust/domain';
import type { ItemEntrada, Modelo, Uso } from './modelo.ts';
import { definicoesDasTools, ErroArgumento, TOOLS, type ContextoTool } from './tools.ts';
import { INSTRUCOES, itemContexto, PROMPT_VERSION } from './prompt.ts';

/** Teto de idas ao modelo num turno, contra laço infinito. */
export const MAX_PASSOS = 6;

/**
 * O modelo às vezes escreve a resposta como texto, fora de responder, e o lead não recebe nada
 * (A27). Sem ter respondido no turno, ele volta ao modelo uma vez com este aviso.
 */
export const AVISO_TEXTO_SOLTO =
  'O texto acima não foi enviado: o lead só recebe o que passa pela tool responder. Se era para o lead, envie com responder. Se o turno é de silêncio, não chame nada.';

export type DependenciasAgente = { db: Db; modelo: Modelo; relogio: Relogio };

export type FimAgente = { status: 'ok' | 'falhou' | 'perdido' | 'substituido' };

export async function rodarAgente(
  deps: DependenciasAgente,
  turno: TurnoEmCurso,
  opcoes: { signal?: AbortSignal } = {},
): Promise<FimAgente> {
  const { db, modelo, relogio } = deps;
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
      promptVersion: PROMPT_VERSION,
    });

  try {
    const turn = await db.cliente(CTX_AGENTE).turns.findUniqueOrThrow({ where: { id: turno.turnId } });
    // O perfil e o contexto são calculados no início do turno e valem para o turno inteiro.
    const { contexto, perfil, leadId, produtoAtivoId } = await montarContextoTurno(
      db.cliente(CTX_AGENTE),
      turn.conversaId,
      relogio.agora(),
    );
    const tools = definicoesDasTools(perfil.tools);
    const ctx: ContextoTool = { db, relogio, turno, conversaId: turn.conversaId, leadId, produtoAtivoId };
    const entrada: ItemEntrada[] = [
      ...(await obterHistoricoConversa(db, turn.conversaId)).map(paraEntrada),
      itemContexto(contexto),
    ];

    let respondeu = false;
    let insistiu = false;
    for (let passo = 0; passo < MAX_PASSOS; passo++) {
      const resposta = await modelo.gerar({ instrucoes: INSTRUCOES, entrada, tools }, opcoes);
      await somarUso(resposta.uso);
      if (resposta.texto) await registrarTextoForaDeTool(db, turno, resposta.texto, relogio);
      if (resposta.chamadas.length === 0) {
        if (!resposta.texto || respondeu || insistiu) return await fim('ok');
        insistiu = true;
        entrada.push({ tipo: 'mensagem', papel: 'assistant', texto: resposta.texto });
        entrada.push({ tipo: 'mensagem', papel: 'developer', texto: AVISO_TEXTO_SOLTO });
        continue;
      }

      for (const chamada of resposta.chamadas) {
        entrada.push({ tipo: 'chamada', ...chamada });
        const args = lerArgumentos(chamada.argumentos);
        const resultado = await guard(chamada.nome, args, perfil.tools, ctx);
        await registrarToolCall(
          db,
          turno,
          { callId: chamada.callId, tool: chamada.nome, args: args ?? chamada.argumentos, result: resultado },
          relogio,
        );
        if (chamada.nome === 'responder' && (resultado as { ok?: unknown }).ok === true) respondeu = true;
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

function paraEntrada(m: MensagemHistorico): ItemEntrada {
  if (m.direcao === 'entrada') return { tipo: 'mensagem', papel: 'user', texto: m.texto ?? '' };
  const marcas = [
    m.origem === 'sistema' || m.origem === 'fallback' ? '[aviso automático]' : '',
    m.origem === 'humano' ? '[equipe Thrust]' : '',
    m.possivelmenteNaoEntregue ? '[possivelmente não entregue]' : '',
  ].filter(Boolean);
  return { tipo: 'mensagem', papel: 'assistant', texto: [...marcas, m.texto ?? ''].join(' ') };
}
