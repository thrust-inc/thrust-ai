// O motor aplicado a uma conversa: o modelo é o do produto da conversa, e as respostas são as gravadas.
import type { Cliente, Transacao } from '../base/index.ts';
import type { FaixaRenda } from '../catalogo/index.ts';
import { resolverDefinicao, type ModeloDeAtendimento } from './definicao.ts';
import { calcularAndamento, type Andamento } from './motor.ts';
import { lerRespostas } from './respostas.ts';

export type ModelosDeAtendimento = ReadonlyMap<string, ModeloDeAtendimento>;

/**
 * O modelo de atendimento que conduz a conversa. O produto é o mesmo que o contexto do turno usa:
 * o produto ativo da conversa ou, sem ele, o do anúncio pelo qual o lead chegou, e só se estiver
 * ativo no catálogo. Vazio quando não há produto ou o produto não tem modelo.
 * A definição volta resolvida para o produto: com as opções que ela pede a ele, como as faixas de renda.
 * Produto que aponta para um modelo que não foi lido é erro de configuração, e lança.
 */
export async function modeloDaConversa(
  db: Cliente | Transacao,
  conversaId: string,
  modelos: ModelosDeAtendimento,
): Promise<{ produtoId: string; modelo: ModeloDeAtendimento } | null> {
  const conversa = await db.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    select: { produtoAtivoId: true, atribuicaoAtiva: { select: { anuncio: { select: { produtoId: true } } } } },
  });
  const produtoId = conversa.produtoAtivoId ?? conversa.atribuicaoAtiva?.anuncio.produtoId ?? null;
  if (!produtoId) return null;
  const produto = await db.produtos.findUnique({
    where: { id: produtoId },
    select: { codigo: true, status: true, modeloAtendimento: true, faixasRenda: true },
  });
  if (!produto || produto.status !== 'ativo' || !produto.modeloAtendimento) return null;
  const modelo = modelos.get(produto.modeloAtendimento);
  if (!modelo) {
    throw new Error(
      `modelo de atendimento "${produto.modeloAtendimento}" não encontrado (produto ${produto.codigo ?? 'sem código'})`,
    );
  }
  const faixasRenda = (produto.faixasRenda ?? []) as unknown as FaixaRenda[];
  return { produtoId, modelo: { ...modelo, definicao: resolverDefinicao(modelo.definicao, { faixasRenda }) } };
}

export interface AndamentoDaConversa extends Andamento {
  /** Código do modelo de atendimento do produto. */
  modelo: string;
  /** Versão da definição usada no cálculo, para Turns e para as evals. */
  versao: string;
}

/** Andamento da conversa no modelo de atendimento do produto dela. Vazio quando não há modelo. */
export async function andamentoDaConversa(
  db: Cliente | Transacao,
  conversaId: string,
  modelos: ModelosDeAtendimento,
): Promise<AndamentoDaConversa | null> {
  const achado = await modeloDaConversa(db, conversaId, modelos);
  if (!achado) return null;
  const { modelo } = achado;
  const respostas = await lerRespostas(db, conversaId);
  return { modelo: modelo.definicao.codigo, versao: modelo.versao, ...calcularAndamento(modelo.definicao, respostas) };
}
