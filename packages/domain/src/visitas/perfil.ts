// Perfil do agente, calculado no início de cada turno e nunca guardado (spec, "O agente").
// Pós-visita: existe visita passada ainda sem resultado consolidado; vale a mais antiga.
// Qualificar e agendar: o resto. alterarVisita só com visita futura; registrarResultadoVisita só
// com visita passada, para o relato do lead quando a equipe já consolidou a visita.
import type { Cliente, Transacao } from '../base/index.ts';

/** Todas as tools que o agente pode ter. Quais valem numa conversa, quem diz é a definição do modelo de atendimento. */
export const TOOLS_DO_AGENTE = [
  'responder',
  'registrarResposta',
  'encerrarConversa',
  'enviarMidia',
  'consultarProduto',
  'obterJanelaVisitas',
  'agendarVisita',
  'transferirParaHumano',
  'alterarVisita',
  'registrarResultadoVisita',
] as const;
export type NomeTool = (typeof TOOLS_DO_AGENTE)[number];

export type Perfil = 'qualificar_agendar' | 'pos_visita';

/** As tools de visita que o momento da conversa comporta. As outras não dependem do perfil. */
const QUALIFICAR_AGENDAR: NomeTool[] = ['obterJanelaVisitas', 'agendarVisita'];
const POS_VISITA: NomeTool[] = ['registrarResultadoVisita', 'obterJanelaVisitas', 'agendarVisita'];

export interface VisitaEmFoco {
  id: string;
  produtoId: string;
  dataHora: Date;
}

export interface PerfilDoTurno {
  perfil: Perfil;
  tools: NomeTool[];
  /** No pós-visita, a visita a aferir; senão, a próxima visita futura, se houver. */
  visitaEmFoco: VisitaEmFoco | null;
}

export async function calcularPerfil(db: Cliente | Transacao, conversaId: string, agora: Date): Promise<PerfilDoTurno> {
  const visitas = await db.visitas.findMany({
    where: { conversaId, status: { not: 'cancelada' } },
    orderBy: { dataHora: 'asc' },
    select: { id: true, produtoId: true, dataHora: true, status: true },
  });
  const passadas = visitas.filter((v) => v.dataHora <= agora);
  const semResultado = passadas.find((v) => v.status === 'agendada');
  const futura = visitas.find((v) => v.dataHora > agora && v.status === 'agendada');
  const foco = (v: (typeof visitas)[number] | undefined): VisitaEmFoco | null =>
    v ? { id: v.id, produtoId: v.produtoId, dataHora: v.dataHora } : null;

  if (semResultado) return { perfil: 'pos_visita', tools: [...POS_VISITA], visitaEmFoco: foco(semResultado) };
  return {
    perfil: 'qualificar_agendar',
    tools: [
      ...QUALIFICAR_AGENDAR,
      ...(futura ? (['alterarVisita'] as const) : []),
      ...(passadas.length ? (['registrarResultadoVisita'] as const) : []),
    ],
    visitaEmFoco: foco(futura),
  };
}
