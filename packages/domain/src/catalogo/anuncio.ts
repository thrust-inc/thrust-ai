// Resolução do anúncio (A20): de onde o lead veio dá o produto do turno. A persona do
// anúncio é só um dado sobre a origem: diz quem a campanha mirava, e não quem o lead é (A31).
// Anúncio sem persona, ou com persona que não está ativa, não tem persona do anúncio.
// Anúncio de produto que não está ativo conta como desconhecido (A24). Se o lead trocou de
// produto, a persona do anúncio antigo não se aplica.
// As personas saem sem códigos internos de categoria e de tipologia (A22).
import type { Cliente, Transacao } from '../base/index.ts';
import type { FormatoAtendimento, RegraRenda } from '../generated/prisma/enums.ts';
import type { InstrucoesPorPolitica } from './arquivo.ts';

export interface PersonaContexto {
  /** Identificador interno, nunca para o lead. */
  codigo: string;
  nome: string;
  padrao: boolean;
  hipotese: string | null;
  tom: string | null;
  emojisMaximo: number | null;
  anguloConexao: string | null;
  descobrirAntesDoConvite: string[];
  regraRenda: RegraRenda | null;
  perguntasComplementares: string[];
  camposHandoffExtras: string[];
  armadilhas: string[];
  argumentosLocais: string[];
  exemplosFala: string[];
  tipologiasFoco: string[];
  categoriasElegiveis: string[];
  formatosAtendimento: FormatoAtendimento[];
  instrucoesPorPolitica: InstrucoesPorPolitica;
}

export interface AnuncioResolvido {
  produto: { id: string; nome: string } | null;
  /** As personas ativas do produto, com a padrão primeiro. */
  personas: PersonaContexto[];
  /** Código da persona que a campanha mirava. Um dado sobre a origem, não sobre o lead. */
  personaDoAnuncio: string | null;
  anuncio: { nome: string | null; textoAnuncio: string | null; cta: string | null } | null;
}

export async function resolverAnuncio(db: Cliente | Transacao, conversaId: string): Promise<AnuncioResolvido> {
  const conversa = await db.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    select: { produtoAtivoId: true, atribuicaoAtiva: { select: { anuncio: true } } },
  });
  const anuncio = conversa.atribuicaoAtiva?.anuncio ?? null;
  const produtoId = conversa.produtoAtivoId ?? anuncio?.produtoId ?? null;
  const produto = produtoId
    ? await db.produtos.findUnique({
        where: { id: produtoId },
        include: { tipologias: true, categorias: true, perfisComprador: { orderBy: { codigo: 'asc' } } },
      })
    : null;
  const resumoAnuncio = anuncio ? { nome: anuncio.nome, textoAnuncio: anuncio.textoAnuncio, cta: anuncio.cta } : null;
  if (!produto || produto.status !== 'ativo') {
    return { produto: null, personas: [], personaDoAnuncio: null, anuncio: resumoAnuncio };
  }

  // A padrão primeiro.
  const ativas = produto.perfisComprador
    .filter((p) => p.status === 'ativa')
    .sort((a, b) => Number(b.padrao) - Number(a.padrao));
  const doMesmoProduto = anuncio?.produtoId === produto.id;
  const daCampanha = doMesmoProduto ? ativas.find((p) => p.id === anuncio.perfilCompradorId) : undefined;

  const rotuloCategoria = new Map(produto.categorias.map((c) => [c.codigo, c.rotuloCliente]));
  const plantas = new Set(produto.tipologias.map((t) => t.nome));
  const personas = ativas.map((persona): PersonaContexto => ({
    codigo: persona.codigo,
    nome: persona.nome,
    padrao: persona.padrao,
    hipotese: persona.hipotese,
    tom: persona.tom,
    emojisMaximo: persona.emojisMaximo,
    anguloConexao: persona.anguloConexao,
    descobrirAntesDoConvite: persona.descobrirAntesDoConvite,
    regraRenda: persona.regraRenda,
    perguntasComplementares: persona.perguntasComplementares,
    camposHandoffExtras: persona.camposHandoffExtras,
    armadilhas: persona.armadilhas,
    argumentosLocais: persona.argumentosLocais,
    exemplosFala: persona.exemplosFala,
    tipologiasFoco: persona.tipologiasFoco.filter((nome) => plantas.has(nome)),
    categoriasElegiveis: persona.categoriasElegiveis.flatMap((c) => rotuloCategoria.get(c) ?? []),
    formatosAtendimento: persona.formatosAtendimento,
    instrucoesPorPolitica: (persona.instrucoesPorPolitica ?? {}) as InstrucoesPorPolitica,
  }));

  return {
    produto: { id: produto.id, nome: produto.nome },
    personas,
    personaDoAnuncio: daCampanha && !daCampanha.padrao ? daCampanha.codigo : null,
    anuncio: resumoAnuncio,
  };
}
