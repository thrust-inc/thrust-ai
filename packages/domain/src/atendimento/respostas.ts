// Estado da conversa no modelo de atendimento: o que já foi respondido, por objetivo.
// Guarda e lê, sem conferir a definição: quem confere é o motor, antes de gravar. A chave que saiu
// da definição continua gravada, para a versão nova da definição não perder o que o lead já disse.
import type { Cliente, Relogio, Transacao } from '../base/index.ts';
import type { DefinicaoModelo } from './definicao.ts';
import type { Situacao } from './motor.ts';

/** Chave do objetivo → valor respondido. */
export type Respostas = Record<string, string>;

/** Grava a resposta do objetivo. Responder de novo troca o valor. */
export async function registrarResposta(
  tx: Transacao,
  p: { conversaId: string; chave: string; valor: string },
  relogio: Relogio,
): Promise<void> {
  const valor = p.valor.trim();
  if (!valor) throw new Error(`resposta vazia para o objetivo "${p.chave}"`);
  const agora = relogio.agora();
  await tx.respostasObjetivo.upsert({
    where: { conversaId_chave: { conversaId: p.conversaId, chave: p.chave } },
    create: { conversaId: p.conversaId, chave: p.chave, valor, createdAt: agora, updatedAt: agora },
    update: { valor, updatedAt: agora },
  });
}

export async function lerRespostas(db: Cliente | Transacao, conversaId: string): Promise<Respostas> {
  const linhas = await db.respostasObjetivo.findMany({ where: { conversaId }, select: { chave: true, valor: true } });
  return Object.fromEntries(linhas.map((l) => [l.chave, l.valor]));
}

/** O lead já respondeu a renda: o objetivo cujas opções são as faixas de renda do produto. */
export function informouRenda(definicao: DefinicaoModelo, respostas: Respostas): boolean {
  return definicao.objetivos.some(
    (o) => o.opcoesDoProduto?.fonte === 'faixasRenda' && respostas[o.chave] !== undefined,
  );
}

/** Motivos pelos quais a conversa já foi passada para a equipe, pelos eventos de passagem. */
export async function lerPassagensFeitas(db: Cliente | Transacao, conversaId: string): Promise<string[]> {
  const eventos = await db.eventos.findMany({
    where: { tipo: 'handoff', entidade: 'Conversas', entidadeId: conversaId },
    select: { dados: true },
  });
  return eventos.flatMap((e) => {
    const motivo = (e.dados as { motivo?: unknown } | null)?.motivo;
    return typeof motivo === 'string' ? [motivo] : [];
  });
}

/** A situação da conversa para o motor: as passagens que já aconteceram e se há visita que vale. */
export async function lerSituacao(db: Cliente | Transacao, conversaId: string): Promise<Situacao> {
  const visitas = await db.visitas.count({ where: { conversaId, status: { not: 'cancelada' } } });
  return { passagensFeitas: await lerPassagensFeitas(db, conversaId), comVisita: visitas > 0 };
}
