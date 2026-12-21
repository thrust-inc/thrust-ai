// Perfil do agente, calculado no início de cada turno e nunca guardado (spec, "O agente").
// Pós-visita: existe visita passada ainda sem resultado consolidado; vale a mais antiga.
// Qualificar e agendar: o resto. alterarVisita só com visita futura; registrarResultadoVisita só
// com visita passada, para o relato do lead quando a equipe já consolidou a visita.
import type { Cliente, Transacao } from '../base/index.ts';

export const TOOLS_DO_AGENTE = [
  'responder',
  // Só na conversa conduzida por um modelo de atendimento: fica fora dos perfis abaixo.
  'registrarResposta',
  'encerrarConversa',
  'definirPerfilComprador',
  'enviarMidia',
  'consultarProduto',
  'buscarProdutos',
  'obterJanelaVisitas',
  'agendarVisita',
  'registrarQualificacao',
  'marcarQualificado',
  'transferirParaHumano',
  'alterarVisita',
  'registrarResultadoVisita',
] as const;
export type NomeTool = (typeof TOOLS_DO_AGENTE)[number];

export type Perfil = 'qualificar_agendar' | 'pos_visita';

const QUALIFICAR_AGENDAR: NomeTool[] = [
  'responder',
  'encerrarConversa',
  'definirPerfilComprador',
  'enviarMidia',
  'consultarProduto',
  'buscarProdutos',
  'obterJanelaVisitas',
  'agendarVisita',
  'registrarQualificacao',
  'marcarQualificado',
  'transferirParaHumano',
];
const POS_VISITA: NomeTool[] = [
  'responder',
  'encerrarConversa',
  'registrarResultadoVisita',
  'consultarProduto',
  'buscarProdutos',
  'obterJanelaVisitas',
  'agendarVisita',
  'transferirParaHumano',
];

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
