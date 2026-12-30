// Os filtros da aba Leads. Ficam fora do componente para serem testados sem a tela.
import type { EtapaDoLead } from '@thrust/domain';

type NoFiltro = { etapa: EtapaDoLead; qualificado: boolean; comEquipe: boolean; passo: { atencao: boolean } };

export type Filtro = 'todos' | 'equipe' | EtapaDoLead;
export const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'equipe', rotulo: 'Dependem da equipe' },
  { id: 'em_conversa', rotulo: 'Em conversa' },
  { id: 'qualificado', rotulo: 'Qualificado' },
  { id: 'com_especialista', rotulo: 'Com especialista' },
  { id: 'com_visita', rotulo: 'Com visita' },
  { id: 'visitou', rotulo: 'Já visitou' },
  { id: 'para_indicar', rotulo: 'Para indicar' },
];
/**
 * Dois filtros olham além da etapa: "Qualificado" mostra os qualificados com e sem visita, e "Com
 * especialista", toda conversa que está com a equipe.
 */
export function passa(l: NoFiltro, f: Filtro): boolean {
  if (f === 'todos') return true;
  if (f === 'equipe') return l.passo.atencao;
  if (f === 'qualificado') return l.qualificado;
  if (f === 'com_especialista') return l.comEquipe;
  return l.etapa === f;
}
