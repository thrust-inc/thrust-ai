// Resolução do anúncio (A20): de onde o lead veio dá o produto, a persona e o gancho do turno.
// Anúncio sem persona, ou com persona que não está ativa, usa a persona padrão do produto.
// Anúncio de produto que não está ativo conta como desconhecido (A24). Se o lead trocou de
// produto, vale a persona padrão do novo, e o gancho do anúncio antigo não se aplica.
// A persona sai sem códigos internos de categoria e de tipologia (A22).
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
  persona: PersonaContexto | null;
  /** A persona veio do anúncio (hipótese da campanha), e não da persona padrão. */
  personaDaCampanha: boolean;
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
        include: { tipologias: true, categorias: true, perfisComprador: true },
      })
    : null;
  const resumoAnuncio = anuncio
    ? { nome: anuncio.nome, gancho: anuncio.gancho, textoAnuncio: anuncio.textoAnuncio, cta: anuncio.cta }
    : null;
  if (!produto || produto.status !== 'ativo') {
    return { produto: null, persona: null, personaDaCampanha: false, gancho: null, anuncio: resumoAnuncio };
  }

  const doMesmoProduto = anuncio?.produtoId === produto.id;
  const daCampanha = doMesmoProduto
    ? produto.perfisComprador.find((p) => p.id === anuncio.perfilCompradorId && p.status === 'ativa')
    : undefined;
  const persona = daCampanha ?? produto.perfisComprador.find((p) => p.padrao) ?? null;

  const rotuloCategoria = new Map(produto.categorias.map((c) => [c.codigo, c.rotuloCliente]));
  const nomeTipologia = new Map(produto.tipologias.map((t) => [t.codigo, t.nome]));
  const personaContexto: PersonaContexto | null = persona && {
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
    tipologiasFoco: persona.tipologiasFoco.flatMap((c) => nomeTipologia.get(c) ?? []),
    categoriasElegiveis: persona.categoriasElegiveis.flatMap((c) => rotuloCategoria.get(c) ?? []),
    formatosAtendimento: persona.formatosAtendimento,
    instrucoesPorPolitica: (persona.instrucoesPorPolitica ?? {}) as InstrucoesPorPolitica,
    rotuloAtendente: persona.rotuloAtendente ?? produto.rotuloAtendente ?? 'especialista',
  };

  return {
    produto: { id: produto.id, nome: produto.nome },
    persona: personaContexto,
    personaDaCampanha: Boolean(daCampanha),
    gancho: doMesmoProduto ? (anuncio.gancho ?? daCampanha?.ganchoPadrao ?? null) : null,
    anuncio: resumoAnuncio,
  };
}
