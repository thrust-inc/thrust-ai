// O motor aplicado a uma conversa: o modelo é o do produto da conversa, e as respostas são as gravadas.
import type { Cliente, Transacao } from '../base/index.ts';
import type { FaixaRenda, FormularioProduto } from '../catalogo/index.ts';
import { resolverDefinicao, type DefinicaoModelo, type ModeloDeAtendimento } from './definicao.ts';
import { calcularAndamento, type Andamento } from './motor.ts';
import { lerRespostas, lerSituacao } from './respostas.ts';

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
  const duvidasFrequentes = await duvidasDoProduto(db, produtoId);
  return {
    produtoId,
    modelo: { ...modelo, definicao: resolverDefinicao(modelo.definicao, { faixasRenda, duvidasFrequentes }) },
  };
}

/** As dúvidas frequentes do produto marcadas para o convite, na ordem do catálogo. */
export async function duvidasDoProduto(
  db: Cliente | Transacao,
  produtoId: string,
): Promise<{ tema: string; rotulo: string; quandoOferecer: string | null }[]> {
  const notas = await db.notasProduto.findMany({
    where: { produtoId, tipo: 'objecao', oferecerNoConvite: true, tema: { not: null } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { rotuloBotao: true, tema: true, quandoOferecer: true },
  });
  return notas.map((n) => ({ tema: n.tema!, rotulo: n.rotuloBotao ?? n.tema!, quandoOferecer: n.quandoOferecer }));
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
  const situacao = await lerSituacao(db, conversaId);
  return {
    modelo: modelo.definicao.codigo,
    versao: modelo.versao,
    ...calcularAndamento(modelo.definicao, respostas, situacao),
  };
}

/**
 * Confere, na subida, se todo produto ativo que aponta para um modelo aponta para um que foi lido.
 * Sem isso, o erro só apareceria no turno do primeiro lead do produto.
 */
export async function conferirModelosDosProdutos(
  db: Cliente | Transacao,
  modelos: ModelosDeAtendimento,
): Promise<void> {
  const produtos = await db.produtos.findMany({
    where: { status: 'ativo', modeloAtendimento: { not: null } },
    select: { codigo: true, nome: true, modeloAtendimento: true, faixasRenda: true, formularios: true },
  });
  const semModelo = produtos.filter((p) => !modelos.has(p.modeloAtendimento!));
  if (semModelo.length) {
    const lista = semModelo.map((p) => `${p.codigo ?? p.nome} → "${p.modeloAtendimento}"`).join(', ');
    throw new Error(`produto ativo com modelo de atendimento que não existe: ${lista}`);
  }
  // O produto precisa ter o que a definição pede a ele, como as faixas de renda.
  for (const p of produtos) {
    const faixasRenda = (p.faixasRenda ?? []) as unknown as FaixaRenda[];
    try {
      const definicao = resolverDefinicao(modelos.get(p.modeloAtendimento!)!.definicao, { faixasRenda });
      conferirFormularios(definicao, (p.formularios ?? []) as unknown as FormularioProduto[]);
    } catch (erro) {
      throw new Error(`produto ${p.codigo ?? p.nome}: ${erro instanceof Error ? erro.message : String(erro)}`, {
        cause: erro,
      });
    }
  }
}

/**
 * O formulário do produto responde objetivos do modelo: cada um precisa existir na definição, e
 * cada valor precisa ser uma opção dele. Sem isso, a resposta do formulário seria recusada no
 * registro e o lead ouviria de novo a pergunta que já respondeu.
 */
function conferirFormularios(definicao: DefinicaoModelo, formularios: FormularioProduto[]): void {
  for (const formulario of formularios) {
    for (const resposta of formulario.respostas) {
      if (resposta.anotacao) continue;
      const objetivo = definicao.objetivos.find((o) => o.chave === resposta.chave);
      if (!objetivo) {
        throw new Error(
          `formulário ${formulario.codigo}: "${resposta.chave}" não é objetivo do modelo ${definicao.codigo}`,
        );
      }
      if (!objetivo.opcoes.length || objetivo.aceitaOutraResposta) continue;
      for (const trecho of resposta.trechos) {
        if (!objetivo.opcoes.some((o) => o.valor === trecho.valor)) {
          throw new Error(
            `formulário ${formulario.codigo}: "${trecho.valor}" não é opção do objetivo "${resposta.chave}"`,
          );
        }
      }
    }
  }
}
