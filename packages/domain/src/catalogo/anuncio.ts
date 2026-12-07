// Resolução do anúncio (A20): de onde o lead veio dá o produto e o gancho do turno. A persona do
// anúncio é só um dado sobre a origem: diz quem a campanha mirava, e não quem o lead é (A31). Quem
// define a persona do lead é o agente, e por isso todas as personas ativas do produto vão ao contexto.
// Anúncio sem persona, ou com persona que não está ativa, não tem persona do anúncio.
// Anúncio de produto que não está ativo conta como desconhecido (A24). Se o lead trocou de
// produto, nem a persona nem o gancho do anúncio antigo se aplicam.
// As personas saem sem códigos internos de categoria e de tipologia (A22).
import type { Cliente, Transacao } from '../base/index.ts';
import type { FormatoAtendimento, RegraRenda } from '../generated/prisma/enums.ts';
import type { InstrucoesPorPolitica } from './arquivo.ts';

export interface PersonaContexto {
  /** Identificador interno: só para definirPerfilComprador, nunca para o lead. */
  codigo: string;
  nome: string;
  padrao: boolean;
  hipotese: string | null;
  tom: string | null;
  emojisMaximo: number | null;
  anguloConexao: string | null;
  ganchoPadrao: string | null;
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
  rotuloAtendente: string;
}

export interface AnuncioResolvido {
  produto: { id: string; nome: string } | null;
  /** As personas ativas do produto, com a padrão. A padrão vale enquanto o agente não define a do lead. */
  personas: PersonaContexto[];
  /** Código da persona que a campanha mirava. Um dado sobre a origem, não sobre o lead. */
  personaDoAnuncio: string | null;
  gancho: string | null;
  anuncio: { nome: string | null; gancho: string | null; textoAnuncio: string | null; cta: string | null } | null;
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
  const resumoAnuncio = anuncio
    ? { nome: anuncio.nome, gancho: anuncio.gancho, textoAnuncio: anuncio.textoAnuncio, cta: anuncio.cta }
    : null;
  if (!produto || produto.status !== 'ativo') {
    return { produto: null, personas: [], personaDoAnuncio: null, gancho: null, anuncio: resumoAnuncio };
  }

  // A padrão primeiro: é a que vale enquanto a persona do lead não está definida.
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
    ganchoPadrao: persona.ganchoPadrao,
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
    rotuloAtendente: persona.rotuloAtendente ?? produto.rotuloAtendente ?? 'especialista',
  }));

  return {
    produto: { id: produto.id, nome: produto.nome },
    personas,
    personaDoAnuncio: daCampanha && !daCampanha.padrao ? daCampanha.codigo : null,
    gancho: doMesmoProduto ? (anuncio.gancho ?? daCampanha?.ganchoPadrao ?? null) : null,
    anuncio: resumoAnuncio,
  };
}
