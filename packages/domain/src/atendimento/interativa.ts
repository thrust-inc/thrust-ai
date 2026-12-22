// Mensagem com opções: os botões ou a lista de um objetivo, nos limites do WhatsApp. O id de cada
// opção leva o objetivo e o valor, e é por ele que o clique do lead vira resposta registrada, sem
// depender de interpretação do texto.
import type { Relogio } from '../base/index.ts';
import type { Db } from '../base/index.ts';
import { CTX_AGENTE } from '../base/index.ts';
import { comoDono, type TurnoEmCurso } from '../turnos/index.ts';
import type { ModeloDeAtendimento, Objetivo } from './definicao.ts';
import { registrarRespostaDoLead } from './registro.ts';

/** Limites da mensagem interativa do WhatsApp. */
export const LIMITES_INTERATIVA = Object.freeze({
  botoes: 3,
  rotuloBotao: 20,
  itensLista: 10,
  rotuloItem: 24,
  corpo: 1024,
});

/** O que fica gravado na mensagem e vai ao canal. */
export interface OpcoesEnviadas {
  objetivo: string;
  formato: 'botoes' | 'lista';
  itens: { id: string; rotulo: string }[];
}

export const idDaOpcao = (chave: string, valor: string) => `${chave}:${valor}`;

/** Nulo quando o id não é de uma opção de objetivo: botão de template, por exemplo. */
export function lerIdDaOpcao(id: string): { chave: string; valor: string } | null {
  const m = /^([a-z][a-z0-9_]*):([a-z][a-z0-9_]*)$/.exec(id);
  return m ? { chave: m[1]!, valor: m[2]! } : null;
}

/** As opções gravadas numa mensagem, para as telas. Nulo quando a mensagem saiu sem opções. */
export function lerOpcoesEnviadas(valor: unknown): OpcoesEnviadas | null {
  if (typeof valor !== 'object' || valor === null) return null;
  const { objetivo, formato, itens } = valor as Record<string, unknown>;
  if (typeof objetivo !== 'string' || (formato !== 'botoes' && formato !== 'lista')) return null;
  if (!Array.isArray(itens) || !itens.length) return null;
  const lidos: OpcoesEnviadas['itens'] = [];
  for (const item of itens as Record<string, unknown>[]) {
    if (typeof item?.id !== 'string' || typeof item.rotulo !== 'string') return null;
    lidos.push({ id: item.id, rotulo: item.rotulo });
  }
  return { objetivo, formato, itens: lidos };
}

const tamanho = (s: string) => [...s].length;

/**
 * As opções do objetivo como mensagem interativa: botões quando são até 3 de até 20 caracteres,
 * lista quando são até 10 de até 24. O que não cabe não vira mensagem com opções.
 */
export function montarOpcoes(objetivo: Objetivo): { ok: true; opcoes: OpcoesEnviadas } | { ok: false; motivo: string } {
  const { opcoes } = objetivo;
  if (!opcoes.length) return { ok: false, motivo: `o objetivo "${objetivo.chave}" não tem opções` };
  const L = LIMITES_INTERATIVA;
  if (opcoes.length > L.itensLista) {
    return {
      ok: false,
      motivo: `o objetivo "${objetivo.chave}" tem ${opcoes.length} opções, e a lista leva até ${L.itensLista}`,
    };
  }
  const maior = Math.max(...opcoes.map((o) => tamanho(o.rotulo)));
  if (maior > L.rotuloItem) {
    return { ok: false, motivo: `o objetivo "${objetivo.chave}" tem rótulo acima de ${L.rotuloItem} caracteres` };
  }
  return {
    ok: true,
    opcoes: {
      objetivo: objetivo.chave,
      formato: opcoes.length <= L.botoes && maior <= L.rotuloBotao ? 'botoes' : 'lista',
      itens: opcoes.map((o) => ({ id: idDaOpcao(objetivo.chave, o.valor), rotulo: o.rotulo })),
    },
  };
}

/**
 * Registra as respostas que o lead deu tocando numa opção, nas mensagens dele deste turno. Roda
 * antes do agente: quando ele lê o contexto, o objetivo já está respondido. O toque que não é de
 * opção de objetivo, ou que o motor recusa, é ignorado, e a mensagem segue como texto.
 */
export async function registrarCliquesDoTurno(
  db: Db,
  turno: TurnoEmCurso,
  conduzido: { produtoId: string; modelo: ModeloDeAtendimento },
  relogio: Relogio,
): Promise<string[]> {
  const cliques = await db.cliente(CTX_AGENTE).mensagens.findMany({
    where: { turnId: turno.turnId, direcao: 'entrada', opcaoId: { not: null } },
    orderBy: [{ dataWhatsapp: 'asc' }, { createdAt: 'asc' }],
    select: { opcaoId: true },
  });
  const registrados: string[] = [];
  for (const { opcaoId } of cliques) {
    const lido = lerIdDaOpcao(opcaoId!);
    if (!lido) continue;
    const r = await comoDono(db, turno, relogio, async (tx, turn) => {
      const { leadId } = await tx.conversas.findUniqueOrThrow({
        where: { id: turn.conversaId },
        select: { leadId: true },
      });
      return registrarRespostaDoLead(
        tx,
        { conversaId: turn.conversaId, leadId, produtoId: conduzido.produtoId, chave: lido.chave, valor: lido.valor },
        conduzido.modelo,
        relogio,
      );
    });
    if (r.ok) registrados.push(lido.chave);
  }
  return registrados;
}
