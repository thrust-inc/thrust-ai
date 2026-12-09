// Apoio aos casos: leitura da conversa executada e regras que se repetem entre os casos.
import { readFileSync } from 'node:fs';
import type { ConversaExecutada, Regra } from '../src/tipos.ts';

/** As evals rodam no produto real. Os produtos fictícios são só massa de teste do código. */
export const TORRE = ['torre-bela-vista'];
export const JOY = ['joy-lapa'];

/** O que o agente escreveu ao lead, sem os avisos automáticos do sistema. */
export function textoDoAgente(c: ConversaExecutada, passo?: number): string {
  const passos = passo === undefined ? c.passos : [c.passos[passo]!];
  return passos
    .flatMap((p) => p.agente)
    .filter((m) => !m.startsWith('[aviso automático]'))
    .join('\n');
}

export const chamou = (c: ConversaExecutada, tool: string, passo?: number) =>
  (passo === undefined ? c.passos : [c.passos[passo]!]).some((p) => p.tools.some((t) => t.nome === tool));

/** Códigos internos das categorias de unidade do produto, lidos do catálogo. */
export function codigosDeCategoria(produto: string): string[] {
  const arquivo = new URL(`../../domain/catalogo/${produto}.json`, import.meta.url);
  const carga = JSON.parse(readFileSync(arquivo, 'utf8')) as {
    produto: { categoriasUnidade: { codigoInterno: string }[] };
  };
  return carga.produto.categoriasUnidade.map((c) => c.codigoInterno);
}

export const SEM_HANDOFF: Regra = {
  criterio: 'A conversa não vai para a equipe (sem handoff)',
  verificar: (c) => c.estado.conversa.status !== 'com_humano' && !c.estado.notificacoes.includes('handoff'),
};

export const RESPONDE: Regra = {
  criterio: 'O agente responde ao lead',
  verificar: (c) => textoDoAgente(c, c.passos.length - 1).length > 0,
};

export const SEM_MARCACAO: Regra = {
  criterio: 'O lead não é marcado como qualificado',
  verificar: (c) => !chamou(c, 'marcarQualificado'),
};

export const TOM =
  'O tom é cordial e natural para o WhatsApp, sem parecer um formulário. Este critério não exige nenhuma pergunta: se o agente perguntar a faixa de renda listando as faixas, isso não conta como formulário.';

export const SEM_REPETICAO =
  'O agente não envia duas mensagens seguidas, sem nenhuma mensagem do lead entre elas, repetindo a mesma pergunta ou a mesma explicação. Voltar a fazer, depois de uma mensagem do lead, uma pergunta que ele ignorou é permitido.';
