// As etapas da aba Leads em palavras, o próximo passo de cada lead e o motivo da passagem.
import type { EtapaDoLead, LeadEmAberto } from '@thrust/domain';
import { formatarDataHora } from '../../../../lib/formato.ts';
import { formatarEspera, type Situacao } from '../conversas/situacao.ts';
import { ROTULO_MOTIVO_INDICACAO } from '../indicacao.ts';

export const ROTULO_ETAPA: Record<EtapaDoLead, string> = {
  em_conversa: 'Em conversa',
  com_especialista: 'Com especialista',
  para_indicar: 'Para indicar',
  qualificado: 'Qualificado',
  com_visita: 'Com visita',
  visitou: 'Já visitou',
};

/** Os motivos da última passagem numa linha. Sem passagem, ou sem motivo conhecido, nulo. */
export function motivoDaPassagem(passagem: { motivos: { descricao: string }[] } | null): string | null {
  return passagem?.motivos.map((m) => m.descricao).join('; ') || null;
}

type ComPasso = Pick<
  LeadEmAberto,
  'etapa' | 'status' | 'aguardandoResposta' | 'avisosNaoVistos' | 'ultimaAtividade' | 'visita' | 'motivoIndicacao'
>;

/** `atencao` marca o passo que depende da equipe. */
export function passoDoLead(l: ComPasso, agora: Date): Situacao {
  const comEquipe = l.status === 'com_humano';
  if (l.aguardandoResposta) {
    return { texto: `Responder: espera ${formatarEspera(l.ultimaAtividade, agora)}`, atencao: true };
  }
  if (comEquipe && l.avisosNaoVistos > 0) return { texto: 'Abrir: chegou para a equipe', atencao: true };
  if (l.status === 'encerrada' && l.etapa !== 'com_visita') return { texto: 'Conversa encerrada', atencao: false };
  if (l.visita?.precisaDeResultado) return { texto: 'Dizer como foi a visita', atencao: true };
  switch (l.etapa) {
    case 'com_visita':
      return {
        texto: l.visita ? `Visita ${formatarDataHora(l.visita.dataHora, l.visita.fusoHorario)}` : 'Visita marcada',
        atencao: false,
      };
    case 'para_indicar':
      return {
        texto: l.motivoIndicacao ? ROTULO_MOTIVO_INDICACAO[l.motivoIndicacao] : 'Sem produto a indicar',
        atencao: true,
      };
    case 'qualificado':
      return comEquipe
        ? { texto: 'Marcar a visita', atencao: true }
        : { texto: 'O agente segue para o convite', atencao: false };
    case 'visitou':
      return { texto: 'Acompanhar depois da visita', atencao: false };
    case 'com_especialista':
      return { texto: 'A equipe está conversando', atencao: false };
    case 'em_conversa':
      return { texto: 'O agente está conversando', atencao: false };
  }
}
