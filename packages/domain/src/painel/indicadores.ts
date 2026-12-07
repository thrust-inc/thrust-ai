// Indicadores do topo da tela de Atendimento. "Hoje" é o dia corrente em São Paulo, onde a
// equipe trabalha, e não o dia do servidor.
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import { formatarNoFuso, instanteLocal } from '../visitas/index.ts';
import { filtroDeConversa, filtroDeProduto } from './escopo.ts';

export const FUSO_DA_EQUIPE = 'America/Sao_Paulo';
/** A partir de quanto tempo sem resposta a conversa com a equipe é destacada. */
export const ESPERA_DESTACADA_MS = 5 * 60_000;
/** Conversas do dia lidas para a 1ª resposta e a taxa. Acima disso, o cálculo é sobre as mais recentes. */
const LIMITE_CONVERSAS_DO_DIA = 2000;

export type IndicadoresDoAtendimento = {
  /** Conversas em que o lead escreveu hoje. */
  chatsHoje: number;
  /** Conversas em com_humano. */
  comEquipe: number;
  /** Conversas com a equipe em que a última mensagem é do lead. */
  aguardandoResposta: number;
  /** Dessas, as que esperam há mais de 5 min. */
  aguardandoMaisDe5Min: number;
  /** Visitas marcadas hoje, fora as canceladas. */
  agendadosHoje: number;
  /** Mediana, em segundos, entre a primeira mensagem do lead hoje e a primeira resposta. */
  primeiraRespostaSeg: number | null;
  /** Fração, de 0 a 1, das conversas de hoje que receberam resposta. */
  taxaResposta: number | null;
};

export function inicioDoDia(agora: Date, fuso: string = FUSO_DA_EQUIPE): Date {
  const [ano, mes, dia] = formatarNoFuso(agora, fuso).data.split('-').map(Number) as [number, number, number];
  return instanteLocal(ano, mes, dia, 0, fuso);
}

function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? (v[meio] as number) : ((v[meio - 1] as number) + (v[meio] as number)) / 2;
}

export async function indicadoresDoAtendimento(
  db: Db,
  ctx: CtxUsuario,
  relogio: Relogio,
): Promise<IndicadoresDoAtendimento> {
  const agora = relogio.agora();
  const hoje = inicioDoDia(agora);
  const cliente = db.cliente(ctx);
  const [daConversa, doProduto] = await Promise.all([filtroDeConversa(db, ctx), filtroDeProduto(db, ctx)]);
  const naoInterna = { interna: false };

  const [doDia, comEquipe, agendadosHoje] = await Promise.all([
    cliente.conversas.findMany({
      where: { ...daConversa, dataUltimaEntrada: { gte: hoje } },
      orderBy: { dataUltimaEntrada: 'desc' },
      take: LIMITE_CONVERSAS_DO_DIA,
      select: {
        mensagens: {
          where: { ...naoInterna, createdAt: { gte: hoje } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { direcao: true, createdAt: true },
        },
      },
    }),
    cliente.conversas.findMany({
      where: { ...daConversa, status: 'com_humano' },
      select: {
        mensagens: {
          where: naoInterna,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { direcao: true, createdAt: true },
        },
      },
    }),
    cliente.visitas.count({ where: { ...doProduto, createdAt: { gte: hoje }, status: { not: 'cancelada' } } }),
  ]);

  const esperando = comEquipe.map((c) => c.mensagens[0]).filter((m) => m?.direcao === 'entrada');
  const limiteEspera = agora.getTime() - ESPERA_DESTACADA_MS;

  // Para cada conversa do dia: a primeira mensagem do lead hoje e a primeira saída depois dela.
  const tempos: number[] = [];
  let comEntrada = 0;
  for (const c of doDia) {
    const entrada = c.mensagens.find((m) => m.direcao === 'entrada');
    if (!entrada) continue;
    comEntrada++;
    const resposta = c.mensagens.find((m) => m.direcao === 'saida' && m.createdAt >= entrada.createdAt);
    if (resposta) tempos.push((resposta.createdAt.getTime() - entrada.createdAt.getTime()) / 1000);
  }
  const med = mediana(tempos);

  return {
    chatsHoje: doDia.length,
    comEquipe: comEquipe.length,
    aguardandoResposta: esperando.length,
    aguardandoMaisDe5Min: esperando.filter((m) => (m?.createdAt.getTime() ?? Infinity) <= limiteEspera).length,
    agendadosHoje,
    primeiraRespostaSeg: med === null ? null : Math.round(med),
    taxaResposta: comEntrada === 0 ? null : tempos.length / comEntrada,
  };
}
