// Os grupos da lista do CHAT: com quem a conversa está. A Triagem é o último grupo, mas vem do
// servidor em páginas, e por isso não passa por aqui.
import type { ConversaDaLista } from './tipos.ts';

const GRUPOS = [
  { id: 'com_humano', rotulo: 'Com a equipe', vazio: 'Nenhuma conversa com a equipe.' },
  { id: 'ativa', rotulo: 'Com o agente', vazio: 'Nenhuma conversa com o agente.' },
  { id: 'encerrada', rotulo: 'Encerradas', vazio: '' },
] as const satisfies readonly { id: ConversaDaLista['status']; rotulo: string; vazio: string }[];

/** Mantém em cada grupo a ordem em que a lista chegou. O das encerradas só existe com alguma. */
export function agrupar<T extends Pick<ConversaDaLista, 'status'>>(lista: T[]) {
  return GRUPOS.map((g) => ({ ...g, conversas: lista.filter((c) => c.status === g.id) })).filter(
    (g) => g.id !== 'encerrada' || g.conversas.length > 0,
  );
}
