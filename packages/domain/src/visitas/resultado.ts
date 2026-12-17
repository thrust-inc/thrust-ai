// registrarResultadoVisita: o relato do lead, a fonte principal, ou o da equipe, pelo painel (spec, "Visitas e
// resultado da visita"). O status de Visitas é derivado dos relatos: vale o do lead, depois o da
// equipe; nao_informado do lead, sem relato da equipe, deixa a visita sem_resultado.
import type { Relogio, Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import type { ErroTool } from '../conversas/index.ts';
import { Impressao, Resultado, type StatusVisita } from '../generated/prisma/enums.ts';

export type ArgsResultadoVisita = {
  leadId: string;
  visitaId: string;
  resultado: Resultado;
  impressao?: Impressao;
  motivo?: string;
  /** Quem da equipe relatou. Sem ele, o relato é o do lead, pelo agente. */
  relatadoPor?: string;
};

const erro = (codigo: ErroTool['codigo'], orientacao: string): ErroTool => ({ ok: false, codigo, orientacao });

/** Status consolidado pelos relatos, do mais recente para o mais antigo. */
function consolidar(relatos: { origem: 'lead' | 'equipe'; resultado: Resultado }[]): StatusVisita {
  const informado = (origem: 'lead' | 'equipe') =>
    relatos.find((r) => r.origem === origem && r.resultado !== 'nao_informado')?.resultado as
      Exclude<Resultado, 'nao_informado'> | undefined;
  return informado('lead') ?? informado('equipe') ?? 'sem_resultado';
}

export async function registrarResultadoVisita(
  tx: Transacao,
  p: ArgsResultadoVisita,
  relogio: Relogio,
): Promise<{ ok: true; status: StatusVisita } | ErroTool> {
  const agora = relogio.agora();
  if (!(p.resultado in Resultado)) {
    return erro('parametro_invalido', 'resultado: realizada, nao_compareceu, cancelada ou nao_informado.');
  }
  if (p.impressao !== undefined && !(p.impressao in Impressao)) {
    return erro('parametro_invalido', 'impressao: positiva, duvida ou negativa.');
  }
  const visita = await tx.visitas.findFirst({
    where: { id: p.visitaId, leadId: p.leadId, status: { not: 'cancelada' } },
    select: { id: true, dataHora: true },
  });
  if (!visita) return erro('visita_nao_encontrada', 'Não há visita com esse id para este lead.');
  if (visita.dataHora > agora) return erro('fora_do_horario', 'A visita ainda não aconteceu.');

  await tx.resultadosVisita.create({
    data: {
      visitaId: visita.id,
      origem: p.relatadoPor ? 'equipe' : 'lead',
      relatadoPor: p.relatadoPor ?? null,
      resultado: p.resultado,
      impressao: p.impressao ?? null,
      motivo: p.motivo?.trim() || null,
      dataRelato: agora,
      createdAt: agora,
      updatedAt: agora,
    },
  });
  const relatos = await tx.resultadosVisita.findMany({
    where: { visitaId: visita.id },
    orderBy: [{ dataRelato: 'desc' }, { createdAt: 'desc' }],
    select: { origem: true, resultado: true },
  });
  const status = consolidar(relatos);
  await tx.visitas.update({ where: { id: visita.id }, data: { status, updatedAt: agora } });
  await registrarEvento(
    tx,
    {
      tipo: 'resultado_visita',
      entidade: 'Visitas',
      entidadeId: visita.id,
      ator: p.relatadoPor ? 'usuario' : 'agente',
      userId: p.relatadoPor,
      dados: { resultado: p.resultado, status },
    },
    relogio,
  );
  return { ok: true, status };
}
