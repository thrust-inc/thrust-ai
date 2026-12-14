// Portão de triagem (A46): a decisão de cada turno, a partir da etapa e do que se leu da mensagem.
// Sem banco e sem modelo: quem lê a conversa e quem grava o resultado está em portao.ts.

/** O que o verificador, ou a regra, diz das mensagens do lead. */
export type LeituraPortao = {
  resultado: 'respondeu' | 'pergunta_concreta' | 'outro_pedido' | 'nao_respondeu';
  /** Respondeu à pergunta do produto, além de trazer outra coisa. */
  respondeuTambem: boolean;
  /** O nome que o lead disse, já conferido. Pode vir em qualquer etapa e com qualquer resultado. */
  nome: string | null;
};

export type EstadoPortao = {
  etapa: 'pendente' | 'pergunta' | 'nome';
  /** A resposta à pergunta do produto, se o lead já a deu. */
  resposta: string | null;
  nome: string | null;
  /** Vezes em que o lead não respondeu na etapa atual. */
  tentativas: number;
};

type Dito = { resposta: string | null; nome: string | null };
export type DecisaoPortao = Dito &
  (
    | { acao: 'perguntar'; etapa: 'pergunta' | 'nome' }
    | { acao: 'reformular' }
    | { acao: 'silenciar' }
    /** Só o motivo respondeu marca a conversa como real. */
    | { acao: 'abrir'; motivo: 'respondeu' | 'pergunta_concreta' | 'outro_pedido' | 'verificador_falhou' }
  );

/** Vezes sem resposta em que o portão para de falar. A primeira reformula a pergunta. */
export const TENTATIVAS_DO_PORTAO = 2;

/** `leitura` nula é o verificador que falhou: o erro vai a favor do lead, e o agente assume. */
export function decidirPortao(estado: EstadoPortao, leitura: LeituraPortao | null, texto: string): DecisaoPortao {
  if (!leitura) {
    return { acao: 'abrir', motivo: 'verificador_falhou', resposta: estado.resposta, nome: estado.nome };
  }
  // Na etapa do nome, "respondeu" fala do nome, e a resposta do produto já está guardada.
  const respondeuProduto =
    estado.resposta === null &&
    (leitura.respondeuTambem || (leitura.resultado === 'respondeu' && estado.etapa !== 'nome'));
  // Um nome numa mensagem que não respondeu ao pedido do nome é texto qualquer que pareceu nome.
  const contraditoria = estado.etapa === 'nome' && leitura.resultado === 'nao_respondeu';
  const dito: Dito = {
    resposta: respondeuProduto ? texto : estado.resposta,
    nome: (contraditoria ? null : leitura.nome) ?? estado.nome,
  };
  if (leitura.resultado === 'outro_pedido') return { acao: 'abrir', motivo: 'outro_pedido', ...dito };
  if (dito.resposta !== null && dito.nome !== null) return { acao: 'abrir', motivo: 'respondeu', ...dito };
  if (leitura.resultado === 'pergunta_concreta') return { acao: 'abrir', motivo: 'pergunta_concreta', ...dito };

  const falta = dito.resposta === null ? 'pergunta' : 'nome';
  if (falta !== estado.etapa) return { acao: 'perguntar', etapa: falta, ...dito };
  return { acao: estado.tentativas === 0 ? 'reformular' : 'silenciar', ...dito };
}
