// Histórico que vai ao modelo: as mensagens da conversa e, entre elas, as consultas ao catálogo dos
// turnos anteriores (A28). Sem a consulta, o modelo vê o que disse e não vê de onde tirou.
import type { ConsultaHistorico, MensagemHistorico } from '@thrust/domain';
import type { ItemEntrada } from './modelo.ts';

/**
 * Tools cujas chamadas voltam ao modelo nos turnos seguintes: as que leem fatos do catálogo. O que
 * as outras fizeram já está nas mensagens (responder) ou no contexto do turno (qualificação,
 * visitas), e a janela de visitas muda com o tempo.
 */
export const TOOLS_NO_HISTORICO = ['consultarProduto', 'buscarProdutos'] as const;

/**
 * Cada consulta entra antes da primeira mensagem posterior a ela. No mesmo instante, ela fica
 * depois da mensagem do lead e antes da resposta do agente, que é a ordem do turno.
 */
export function entradaDoHistorico(mensagens: MensagemHistorico[], consultas: ConsultaHistorico[]): ItemEntrada[] {
  const entrada: ItemEntrada[] = [];
  let proxima = 0;
  const consultasAte = (m?: MensagemHistorico) => {
    for (; proxima < consultas.length; proxima++) {
      const c = consultas[proxima]!;
      const antes =
        !m || c.data.getTime() < m.data.getTime() || (c.data.getTime() === m.data.getTime() && m.direcao === 'saida');
      if (!antes) break;
      entrada.push({ tipo: 'chamada', callId: c.callId, nome: c.tool, argumentos: JSON.stringify(c.args) });
      entrada.push({ tipo: 'resultado', callId: c.callId, saida: JSON.stringify(c.result) });
    }
  };
  for (const m of mensagens) {
    consultasAte(m);
    entrada.push(paraEntrada(m));
  }
  consultasAte();
  return entrada;
}

function paraEntrada(m: MensagemHistorico): ItemEntrada {
  if (m.direcao === 'entrada') return { tipo: 'mensagem', papel: 'user', texto: m.texto ?? '' };
  const marcas = [
    m.origem === 'sistema' || m.origem === 'fallback' ? '[aviso automático]' : '',
    m.origem === 'humano' ? '[equipe Thrust]' : '',
    m.possivelmenteNaoEntregue ? '[possivelmente não entregue]' : '',
  ].filter(Boolean);
  return { tipo: 'mensagem', papel: 'assistant', texto: [...marcas, m.texto ?? ''].join(' ') };
}
