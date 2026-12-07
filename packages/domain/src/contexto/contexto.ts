// Contexto do turno (A14): o bloco estruturado que o agente recebe a cada turno, junto com as
// últimas mensagens. Data e hora no fuso do produto ativo, perfil, produto (só o que é proativo e
// tem texto, mais os temas), persona e gancho do anúncio, dados e qualificações do lead e visitas.
// O enquadramento (A21) não entra: ele é da ficha do especialista.
// Quando a persona tem instrução sobre uma política, a política vem junto, mesmo reativa ou sem
// resposta (A26): o núcleo manda seguir a política, e o modelo precisa ver as duas.
import type { Cliente, Transacao } from '../base/index.ts';
import {
  consultarProduto,
  resolverAnuncio,
  type AnuncioResolvido,
  type FaixaRenda,
  type ItemProduto,
} from '../catalogo/index.ts';
import {
  avaliarCompatibilidade,
  paraCompatibilidade,
  produtoParaCompatibilidade,
  salarioMinimoEm,
} from '../qualificacao/index.ts';
import { calcularPerfil, formatarNoFuso, type PerfilDoTurno } from '../visitas/index.ts';

const FUSO_PADRAO = 'America/Sao_Paulo';

export interface ContextoTurno {
  agora: { data: string; hora: string; diaSemana: string; fuso: string };
  perfil: PerfilDoTurno['perfil'];
  visitaEmFoco: { id: string; produto: string; dataHora: string } | null;
  /** O nome do perfil do WhatsApp não entra: pode ser um apelido ou o nome de uma loja. */
  lead: { nomeCompleto: string | null; dados: Record<string, unknown> };
  produtoAtivo:
    | (NonNullable<Awaited<ReturnType<typeof resumo>>> & {
        id: string;
        faixasRenda: { codigo: string; rotulo: string }[];
      })
    | null;
  persona: AnuncioResolvido['persona'];
  personaDaCampanha: boolean;
  gancho: string | null;
  anuncio: AnuncioResolvido['anuncio'];
  qualificacoes: {
    produtoId: string;
    produto: string;
    status: string;
    camposFaltando: string[];
    requisitoNaoAtendido: string | null;
    /** Últimos sinais marcados; ficam quando a marcação sai. */
    sinaisInteresse: string[];
    marcado: boolean;
    saidaMarcacao: 'curiosidade' | 'compatibilidade' | null;
  }[];
  visitas: { id: string; produto: string; dataHora: string; status: string }[];
}

async function resumo(db: Cliente | Transacao, produtoId: string, politicasDaPersona: string[]) {
  const r = await consultarProduto(db, { produtoId });
  if (!r.ok || r.tipo !== 'resumo') return null;
  const comTexto = (i: ItemProduto) => i.resposta !== null || i.detalhes !== undefined;
  const itens = r.itens.filter(comTexto);
  for (const tema of politicasDaPersona) {
    if (itens.some((i) => i.tipo === 'politica' && i.tema === tema)) continue;
    const doTema = await consultarProduto(db, { produtoId, tema });
    if (doTema.ok && doTema.tipo === 'tema') itens.push(...doTema.itens.filter((i) => i.tipo === 'politica'));
  }
  return { ...r.produto, itens, temas: r.temas, reservado: r.reservado };
}

const CAMPOS_DADOS = [
  'finalidade',
  'usoPretendido',
  'paraQuem',
  'motivacao',
  'situacaoMoradia',
  'regioes',
  'renda',
  'rendaMinSm',
  'rendaMaxSm',
  'rendaRecusada',
  'parcela',
  'prazoMeses',
  'formaPagamento',
  'fgtsOuEntrada',
  'quemDecideJunto',
  'financiamento',
] as const;

export async function montarContextoTurno(
  db: Cliente | Transacao,
  conversaId: string,
  agora: Date,
): Promise<{ contexto: ContextoTurno; perfil: PerfilDoTurno; leadId: string; produtoAtivoId: string | null }> {
  const conversa = await db.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    include: { lead: { include: { dadosLead: true } } },
  });
  const anuncio = await resolverAnuncio(db, conversaId);
  const produtoAtivoId = anuncio.produto?.id ?? null;
  const produto = produtoAtivoId ? await db.produtos.findUniqueOrThrow({ where: { id: produtoAtivoId } }) : null;
  const fuso = produto?.fusoHorario ?? FUSO_PADRAO;
  const perfil = await calcularPerfil(db, conversaId, agora);
  const sm = salarioMinimoEm(agora);

  const d = conversa.lead.dadosLead;
  const dados: Record<string, unknown> = {};
  for (const campo of CAMPOS_DADOS) {
    const v = d?.[campo];
    if (v === null || v === undefined || v === false || (Array.isArray(v) && !v.length)) continue;
    dados[campo] = typeof v === 'object' && !Array.isArray(v) ? Number(v) : v;
  }

  const qualificacoes = await db.qualificacoes.findMany({
    where: { leadId: conversa.leadId },
    include: { produto: { select: { nome: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const dadosCompat = paraCompatibilidade(d, sm);
  const qualifs: ContextoTurno['qualificacoes'] = [];
  for (const q of qualificacoes) {
    const c = avaliarCompatibilidade(dadosCompat, await produtoParaCompatibilidade(db, q.produtoId), sm);
    qualifs.push({
      produtoId: q.produtoId,
      produto: q.produto.nome,
      status: q.status,
      camposFaltando: c.camposFaltando,
      requisitoNaoAtendido: c.requisitoNaoAtendido,
      sinaisInteresse: q.sinaisInteresse,
      marcado: q.dataMarcacaoInteresse !== null,
      saidaMarcacao: q.saidaMarcacao,
    });
  }

  const visitas = await db.visitas.findMany({
    where: { conversaId, status: { not: 'cancelada' } },
    include: { produto: { select: { nome: true, fusoHorario: true } } },
    orderBy: { dataHora: 'desc' },
    take: 5,
  });
  const visitasCtx = visitas.map((v) => ({
    id: v.id,
    produto: v.produto.nome,
    dataHora: formatarNoFuso(v.dataHora, v.produto.fusoHorario).iso,
    status: v.status,
  }));
  const foco = perfil.visitaEmFoco ? visitasCtx.find((v) => v.id === perfil.visitaEmFoco!.id) : undefined;

  const politicasDaPersona = Object.keys(anuncio.persona?.instrucoesPorPolitica ?? {}).filter((t) => t !== 'geral');
  const resumoProduto = produtoAtivoId ? await resumo(db, produtoAtivoId, politicasDaPersona) : null;
  const f = formatarNoFuso(agora, fuso);
  return {
    contexto: {
      agora: { data: f.data, hora: f.hora, diaSemana: f.diaSemana, fuso },
      perfil: perfil.perfil,
      visitaEmFoco: foco ? { id: foco.id, produto: foco.produto, dataHora: foco.dataHora } : null,
      lead: { nomeCompleto: conversa.lead.nomeCompleto, dados },
      produtoAtivo:
        resumoProduto && produto
          ? {
              id: produto.id,
              ...resumoProduto,
              faixasRenda: ((produto.faixasRenda ?? []) as unknown as FaixaRenda[]).map((x) => ({
                codigo: x.codigo,
                rotulo: x.rotuloCliente,
              })),
            }
          : null,
      persona: anuncio.persona,
      personaDaCampanha: anuncio.personaDaCampanha,
      gancho: anuncio.gancho,
      anuncio: anuncio.anuncio,
      qualificacoes: qualifs,
      visitas: visitasCtx,
    },
    perfil,
    leadId: conversa.leadId,
    produtoAtivoId,
  };
}
