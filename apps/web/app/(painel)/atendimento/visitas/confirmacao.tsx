import type { EstadoConfirmacao } from '@thrust/domain';
import { Ponto } from '@/components/painel/ponto';

const ROTULO: Record<EstadoConfirmacao, string> = {
  a_enviar: 'Sai 24 h antes',
  sem_resposta: 'Enviada, sem resposta',
  respondeu: 'O lead respondeu',
  nao_enviada: 'Marcada em cima da hora',
};
const TOM = { a_enviar: 'apagado', sem_resposta: 'atencao', respondeu: 'sucesso', nao_enviada: 'apagado' } as const;

/** Em que pé está a confirmação da visita, com a bolinha de estado. */
export function Confirmacao({ estado }: { estado: EstadoConfirmacao }) {
  return (
    <span className="flex items-center gap-2">
      <Ponto tom={TOM[estado]} pulsando={false} />
      {ROTULO[estado]}
    </span>
  );
}
