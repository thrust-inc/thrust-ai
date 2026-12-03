// obterJanelaVisitas (A7): os horários livres do produto, agrupados por dia, em ISO 8601 com o
// deslocamento do fuso do produto. Produto que não está ativo não recebe visita (A24).
import type { Cliente, Relogio, Transacao } from '../base/index.ts';
import type { ErroTool } from '../conversas/index.ts';
import { calcularHorarios, formatarNoFuso, HORIZONTE_VISITA_DIAS, type JanelaLocal } from './horarios.ts';

export type JanelaVisitas =
  { ok: true; fuso: string; dias: { data: string; diaSemana: string; horarios: string[] }[] } | ErroTool;

const hhmm = (d: Date) => d.toISOString().slice(11, 16);

/** Horários livres do produto ativo, como instantes. Vazio se o produto não está ativo. */
export async function horariosLivres(
  db: Cliente | Transacao,
  produtoId: string,
  agora: Date,
): Promise<{ fuso: string; horarios: Date[] } | null> {
  const produto = await db.produtos.findUnique({ where: { id: produtoId }, include: { janelasVisita: true } });
  if (!produto || produto.status !== 'ativo') return null;
  const ate = new Date(agora.getTime() + (HORIZONTE_VISITA_DIAS + 1) * 24 * 3600_000);
  const bloqueios = await db.bloqueiosVisita.findMany({
    where: { produtoId, fim: { gt: agora }, inicio: { lt: ate } },
    select: { inicio: true, fim: true },
  });
  const janelas: JanelaLocal[] = produto.janelasVisita.map((j) => ({
    diaSemana: j.diaSemana,
    horaInicio: hhmm(j.horaInicio),
    horaFim: hhmm(j.horaFim),
    duracaoSlotMin: j.duracaoSlotMin,
  }));
  return {
    fuso: produto.fusoHorario,
    horarios: calcularHorarios({ janelas, bloqueios, fuso: produto.fusoHorario, agora }),
  };
}

export async function obterJanelaVisitas(
  db: Cliente | Transacao,
  produtoId: string,
  relogio: Relogio,
): Promise<JanelaVisitas> {
  const livres = await horariosLivres(db, produtoId, relogio.agora());
  if (!livres) {
    return { ok: false, codigo: 'parametro_invalido', orientacao: 'Este produto não está disponível para visitas.' };
  }
  const dias = new Map<string, { data: string; diaSemana: string; horarios: string[] }>();
  for (const h of livres.horarios) {
    const f = formatarNoFuso(h, livres.fuso);
    const dia = dias.get(f.data) ?? { data: f.data, diaSemana: f.diaSemana, horarios: [] };
    dia.horarios.push(f.iso);
    dias.set(f.data, dia);
  }
  return { ok: true, fuso: livres.fuso, dias: [...dias.values()] };
}
