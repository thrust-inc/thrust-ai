// Templates dos envios de visita. Saem fora da janela de 24 h e, dentro dela, quando a conversa
// está com_humano. O nome, o texto e o status de aprovação vêm da Meta, pela sincronização: mudar
// um template é criá-lo lá, sem mexer no código. O que fica aqui é a ligação do nome com a
// finalidade e o valor de cada variável (em visitas.ts).
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import type { TemplateDaMeta } from '../canal/index.ts';

export type EnvioVisita = 'confirmacao' | 'lembrete' | 'verificacao1' | 'verificacao2';

export const IDIOMA_TEMPLATES = 'pt_BR';

/** Valor de Templates.finalidade para cada envio de visita. */
export const FINALIDADE = {
  confirmacao: 'confirmacao',
  lembrete: 'lembrete',
  verificacao1: 'verificacao_1',
  verificacao2: 'verificacao_2',
} as const satisfies Record<EnvioVisita, string>;
/** Template da conta que não é de envio de visita: fica na tabela, e o Agendador não o usa. */
export const FINALIDADE_OUTRA = 'outra';
/** Template que deixou de existir na Meta. A linha fica, porque Mensagens aponta para ela. */
export const STATUS_REMOVIDO = 'removido';

/** As variáveis que o Agendador sabe preencher. Template com outra não é enviado. */
export const VARIAVEIS_CONHECIDAS = ['nome', 'produto', 'data', 'hora', 'endereco', 'atendente'] as const;

// visita_<finalidade>, com _v<número> opcional para a versão nova de um texto (a Meta bloqueia o
// nome de um template apagado por 30 dias).
const NOME = /^visita_(confirmacao|lembrete|verificacao_1|verificacao_2)(?:_v(\d+))?$/;
const VARIAVEL = /\{\{\s*(\w+)\s*\}\}/g;

export function lerNomeDoTemplate(nome: string): { finalidade: string; versao: number } | null {
  const m = NOME.exec(nome);
  return m ? { finalidade: m[1]!, versao: m[2] ? Number(m[2]) : 1 } : null;
}

/** Na ordem em que aparecem no texto, sem repetição. */
export function variaveisDoCorpo(corpo: string): string[] {
  return [...new Set([...corpo.matchAll(VARIAVEL)].map((m) => m[1]!))];
}

/** O texto que o lead recebe, para o CHAT mostrar a mensagem como ela saiu. */
export function renderizarTemplate(corpo: string, parametros: Record<string, string>): string {
  return corpo.replace(VARIAVEL, (_, nome: string) => parametros[nome] ?? '');
}

const STATUS: Record<string, string> = {
  APPROVED: 'aprovado',
  PENDING: 'pendente',
  REJECTED: 'rejeitado',
  PAUSED: 'pausado',
  DISABLED: 'desativado',
};
/** Só APPROVED libera o envio. Status que a Meta criar depois entra como veio, em minúsculas. */
export function statusDeAprovacao(statusMeta: string): string {
  return STATUS[statusMeta] ?? (statusMeta.toLowerCase() === 'aprovado' ? 'desconhecido' : statusMeta.toLowerCase());
}

/** Entre templates aprovados da mesma finalidade, vale o de versão mais alta. */
export function escolherTemplate<T extends { nome: string }>(templates: readonly T[]): T | null {
  const versao = (t: T) => lerNomeDoTemplate(t.nome)?.versao ?? 0;
  return templates.reduce<T | null>((melhor, t) => (!melhor || versao(t) > versao(melhor) ? t : melhor), null);
}

/**
 * Deixa a tabela Templates igual à lista da Meta, para todos os números da conta (WABA). A lista
 * tem que ser a completa: o que não está nela fica como removido. Quem chama não passa lista parcial.
 */
export async function sincronizarTemplates(
  db: Db,
  wabaId: string,
  lista: readonly TemplateDaMeta[],
  relogio: Relogio,
): Promise<void> {
  const agora = relogio.agora();
  await db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    const contas = await tx.waAccounts.findMany({ where: { wabaId }, select: { id: true } });
    for (const { id: waAccountId } of contas) {
      const vistos: string[] = [];
      for (const t of lista) {
        const dados = {
          categoria: t.categoria,
          corpo: t.corpo,
          variaveis: t.corpo ? variaveisDoCorpo(t.corpo) : [],
          statusAprovacao: statusDeAprovacao(t.status),
          finalidade: lerNomeDoTemplate(t.nome)?.finalidade ?? FINALIDADE_OUTRA,
          updatedAt: agora,
        };
        const linha = await tx.templates.upsert({
          where: { waAccountId_nome_idioma: { waAccountId, nome: t.nome, idioma: t.idioma } },
          create: { waAccountId, nome: t.nome, idioma: t.idioma, ...dados, createdAt: agora },
          update: dados,
          select: { id: true },
        });
        vistos.push(linha.id);
      }
      await tx.templates.updateMany({
        where: { waAccountId, id: { notIn: vistos }, statusAprovacao: { not: STATUS_REMOVIDO } },
        data: { statusAprovacao: STATUS_REMOVIDO, updatedAt: agora },
      });
    }
  });
}
