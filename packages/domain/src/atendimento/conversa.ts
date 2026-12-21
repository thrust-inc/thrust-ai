// O motor aplicado a uma conversa: o modelo é o do produto ativo, e as respostas são as gravadas.
import type { Cliente, Transacao } from '../base/index.ts';
import type { ModeloDeAtendimento } from './definicao.ts';
import { calcularAndamento, type Andamento } from './motor.ts';
import { lerRespostas } from './respostas.ts';

export interface AndamentoDaConversa extends Andamento {
  /** Código do modelo de atendimento do produto ativo. */
  modelo: string;
  /** Versão da definição usada no cálculo, para Turns e para as evals. */
  versao: string;
}

/**
 * Andamento da conversa no modelo de atendimento do produto ativo. Vazio quando a conversa não tem
 * produto ativo ou o produto não tem modelo: nesse caso o atendimento não é conduzido pelo motor.
 * Produto que aponta para um modelo que não foi lido é erro de configuração, e lança.
 */
export async function andamentoDaConversa(
  db: Cliente | Transacao,
  conversaId: string,
  modelos: ReadonlyMap<string, ModeloDeAtendimento>,
): Promise<AndamentoDaConversa | null> {
  const conversa = await db.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    select: { produtoAtivo: { select: { codigo: true, modeloAtendimento: true } } },
  });
  const codigo = conversa.produtoAtivo?.modeloAtendimento;
  if (!codigo) return null;
  const modelo = modelos.get(codigo);
  if (!modelo) {
    const produto = conversa.produtoAtivo?.codigo ?? 'sem código';
    throw new Error(`modelo de atendimento "${codigo}" não encontrado (produto ${produto})`);
  }
  const respostas = await lerRespostas(db, conversaId);
  return { modelo: codigo, versao: modelo.versao, ...calcularAndamento(modelo.definicao, respostas) };
}
