// Cada pendência da fila de Hoje em palavras: o prazo, o que fazer, por que e para onde ir.
import type { Pendencia } from '@thrust/domain';
import { diasAte } from '../../../../lib/dia.ts';
import { formatarHora, formatarTelefone } from '../../../../lib/formato.ts';
import { formatarEspera } from '../conversas/situacao.ts';
import { ROTULO_MOTIVO_INDICACAO } from '../indicacao.ts';
import { motivoDaPassagem } from '../leads/passo.ts';

export type ItemDaFila = {
  /** O que se lê primeiro: há quanto tempo, ou a que horas. */
  tempo: string;
  rotulo: string;
  urgente: boolean;
  titulo: string;
  contexto: string;
  acao: string;
  href: string;
};

/** "12 min", "2 dias": a espera sem o "há". */
const duracao = (desde: Date, agora: Date) => {
  const espera = formatarEspera(desde, agora).replace(/^há /, '');
  return espera === 'menos de 1 min' ? 'Agora' : espera;
};

export function itemDaFila(p: Pendencia, agora: Date): ItemDaFila {
  const nome = p.lead.nome ?? formatarTelefone(p.lead.telefone);
  const conversa = `/atendimento/conversas/${p.conversaId}`;
  switch (p.tipo) {
    case 'responder':
      return {
        tempo: duracao(p.quando, agora),
        rotulo: 'esperando',
        urgente: true,
        titulo: `Responder ${nome}`,
        contexto:
          [motivoDaPassagem(p.passagem)?.concat('.'), p.mensagem && `“${p.mensagem}”`].filter(Boolean).join(' ') ||
          'Chegou para a equipe, e ninguém abriu ainda.',
        acao: 'Responder',
        href: conversa,
      };
    case 'marcar':
      return {
        tempo: duracao(p.quando, agora),
        rotulo: 'esperando horário',
        urgente: true,
        titulo: `Marcar a visita de ${nome}`,
        contexto: [
          p.preferencia.length ? `Prefere: ${p.preferencia.join(', ')}.` : 'Aceitou a visita.',
          `${p.produto}.`,
          p.mensagem && `“${p.mensagem}”`,
        ]
          .filter(Boolean)
          .join(' '),
        acao: 'Marcar',
        href: `${conversa}?lead=1`,
      };
    case 'janela':
      return {
        tempo: formatarHora(p.quando),
        rotulo: 'a janela fecha',
        urgente: true,
        titulo: `Retomar com ${nome}`,
        contexto: 'A última mensagem foi nossa. Depois desse horário, só dá para escrever quando o lead responder.',
        acao: 'Retomar',
        href: conversa,
      };
    case 'confirmar':
      return {
        tempo: formatarHora(p.quando, p.fusoHorario),
        rotulo: diasAte(p.quando, agora, p.fusoHorario) === 0 ? 'visita hoje' : 'visita amanhã',
        urgente: false,
        titulo: `Confirmar a visita de ${nome}`,
        contexto: `Recebeu a confirmação e não respondeu. ${p.produto}.`,
        acao: 'Abrir conversa',
        href: conversa,
      };
    case 'resultado': {
      const dias = -diasAte(p.quando, agora, p.fusoHorario);
      return {
        tempo: dias === 0 ? 'Hoje' : dias === 1 ? 'Ontem' : `${dias} dias`,
        rotulo: `visita às ${formatarHora(p.quando, p.fusoHorario)}`,
        urgente: false,
        titulo: `Dizer como foi a visita de ${nome}`,
        contexto: `Falta o resultado. ${p.produto}.`,
        acao: 'Registrar',
        href: '/atendimento/visitas',
      };
    }
    case 'parada':
      return {
        tempo: duracao(p.quando, agora),
        rotulo: 'parada',
        urgente: false,
        titulo: `Retomar com ${nome}`,
        contexto: 'Está com a equipe, então o agente não fala com o lead. A janela de 24 horas fechou.',
        acao: 'Abrir conversa',
        href: conversa,
      };
    case 'indicar':
      return {
        tempo: duracao(p.quando, agora),
        rotulo: 'sem produto',
        urgente: false,
        titulo: `Ver o caso de ${nome}`,
        contexto: `${ROTULO_MOTIVO_INDICACAO[p.motivo]}. O agente não tem outro produto para indicar.`,
        acao: 'Abrir conversa',
        href: conversa,
      };
  }
}
