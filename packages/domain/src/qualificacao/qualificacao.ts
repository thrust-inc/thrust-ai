// Qualificação gravada (B9, A21). O lead está qualificado num produto quando a compatibilidade,
// calculada aqui, bate e o modelo marcou o interesse real com sinais que seguem a regra do núcleo.
// Todo dado novo recalcula todos os produtos do lead. Quando a compatibilidade deixa de bater, a
// marcação é apagada: se o dado voltar, o modelo precisa marcar de novo, e pode aproveitar os sinais
// que já observou. Se o lead perde a qualificação com visita futura no produto, a visita continua
// agendada e a equipe recebe um alerta em Eventos.
import type { Cliente, Relogio, Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { concederAcesso, marcarConversaReal, registrarEventoMeta } from '../efeitos/index.ts';
import type { CriteriosQualificacao, RequisitoQualificacao } from '../catalogo/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { SinalInteresse, StatusQualificacao } from '../generated/prisma/enums.ts';
import {
  avaliarCompatibilidade,
  salarioMinimoEm,
  type Compatibilidade,
  type DadosParaCompatibilidade,
} from './compatibilidade.ts';

/** Campos do lead que o agente ou a equipe informam. Ausente = não muda; null = apaga. */
export type DadosLeadInformados = Partial<
  Pick<
    Prisma.DadosLeadUncheckedCreateInput,
    | 'finalidade'
    | 'usoPretendido'
    | 'paraQuem'
    | 'motivacao'
    | 'situacaoMoradia'
    | 'renda'
    | 'rendaMinSm'
    | 'rendaMaxSm'
    | 'rendaRecusada'
    | 'parcela'
    | 'prazoMeses'
    | 'formaPagamento'
    | 'fgtsOuEntrada'
    | 'quemDecideJunto'
    | 'financiamento'
    | 'possuiImovel'
  > & { regioes: string[] }
>;

export interface QualificacaoCalculada {
  status: StatusQualificacao;
  compatibilidade: Compatibilidade;
  /** A marcação de interesse do modelo foi apagada neste recálculo. */
  marcacaoRemovida: boolean;
  /** O lead passou a desqualificado neste recálculo: é quando se olha se há produto a indicar (A37). */
  desqualificouAgora: boolean;
}

/**
 * Grava os dados do lead e recalcula todas as qualificações dele, criando a do produto informado.
 * `semContorno`: requisitos contornáveis do produto informado que o lead disse não ter como contornar.
 */
export async function gravarDadosLead(
  tx: Transacao,
  p: { leadId: string; produtoId?: string; dados: DadosLeadInformados; semContorno?: RequisitoQualificacao[] },
  relogio: Relogio,
): Promise<{ qualificacoes: Record<string, QualificacaoCalculada> }> {
  const agora = relogio.agora();
  await tx.dadosLead.upsert({
    where: { leadId: p.leadId },
    create: { ...p.dados, leadId: p.leadId, createdAt: agora, updatedAt: agora },
    update: { ...p.dados, updatedAt: agora },
  });
  if (p.produtoId && p.semContorno?.length) {
    const atual = await tx.qualificacoes.findUnique({
      where: { leadId_produtoId: { leadId: p.leadId, produtoId: p.produtoId } },
      select: { requisitosSemContorno: true },
    });
    const requisitosSemContorno = [...new Set([...(atual?.requisitosSemContorno ?? []), ...p.semContorno])];
    await tx.qualificacoes.upsert({
      where: { leadId_produtoId: { leadId: p.leadId, produtoId: p.produtoId } },
      create: { leadId: p.leadId, produtoId: p.produtoId, requisitosSemContorno, createdAt: agora, updatedAt: agora },
      update: { requisitosSemContorno },
    });
  }
  return { qualificacoes: await recalcularQualificacoes(tx, p.leadId, relogio, p.produtoId) };
}

/**
 * Recalcula a compatibilidade de todos os produtos do lead. Só mexe no status e no enquadramento:
 * nunca marca interesse. A qualificação manual da equipe não é recalculada.
 */
export async function recalcularQualificacoes(
  tx: Transacao,
  leadId: string,
  relogio: Relogio,
  produtoNovo?: string,
): Promise<Record<string, QualificacaoCalculada>> {
  const agora = relogio.agora();
  if (produtoNovo) {
    await tx.qualificacoes.upsert({
      where: { leadId_produtoId: { leadId, produtoId: produtoNovo } },
      create: { leadId, produtoId: produtoNovo, createdAt: agora, updatedAt: agora },
      update: {},
    });
  }
  const dados = paraCompatibilidade(await tx.dadosLead.findUnique({ where: { leadId } }), salarioMinimoEm(agora));
  const qualificacoes = await tx.qualificacoes.findMany({ where: { leadId } });
  const r: Record<string, QualificacaoCalculada> = {};
  for (const q of qualificacoes) {
    const compatibilidade = avaliarCompatibilidade(
      dados,
      await produtoParaCompatibilidade(tx, q.produtoId),
      salarioMinimoEm(agora),
      q.requisitosSemContorno as RequisitoQualificacao[],
    );
    // O "sem contorno" de um requisito que voltou a bater não vale mais.
    const requisitosSemContorno = q.requisitosSemContorno.filter((r) =>
      compatibilidade.requisitosNaoAtendidos.includes(r as RequisitoQualificacao),
    );
    if (q.origem === 'manual') {
      r[q.produtoId] = { status: q.status, compatibilidade, marcacaoRemovida: false, desqualificouAgora: false };
      continue;
    }
    const compativel = compatibilidade.resultado === 'compativel';
    const marcado = compativel && q.dataMarcacaoInteresse !== null;
    const status: StatusQualificacao =
      compatibilidade.resultado === 'incompativel' ? 'desqualificado' : marcado ? 'qualificado' : 'em_andamento';
    await tx.qualificacoes.update({
      where: { id: q.id },
      data: {
        status,
        motivoDesqualificacao: status === 'desqualificado' ? compatibilidade.requisitoNaoAtendido : null,
        requisitosSemContorno,
        categoriasElegiveis: compatibilidade.enquadramento.categoriasElegiveis,
        enquadramentoAConfirmar: compatibilidade.enquadramento.aConfirmar,
        // Os sinais ficam: o que o lead disse continua valendo quando o dado volta.
        ...(!compativel && q.dataMarcacaoInteresse !== null
          ? { dataMarcacaoInteresse: null, saidaMarcacao: 'compatibilidade' as const }
          : {}),
        updatedAt: agora,
      },
    });
    if (status !== q.status) await eventoStatus(tx, q.id, q.status, status, relogio);
    if (q.status === 'qualificado' && status !== 'qualificado') {
      await alertarVisitasFuturas(tx, { leadId, produtoId: q.produtoId, status, compatibilidade }, relogio);
    }
    const marcacaoRemovida = !compativel && q.dataMarcacaoInteresse !== null;
    r[q.produtoId] = {
      status,
      compatibilidade,
      marcacaoRemovida,
      desqualificouAgora: status === 'desqualificado' && q.status !== 'desqualificado',
    };
  }
  return r;
}

/** A visita continua agendada; a equipe decide pelo alerta no DASH. */
async function alertarVisitasFuturas(
  tx: Transacao,
  p: { leadId: string; produtoId: string; status: StatusQualificacao; compatibilidade: Compatibilidade },
  relogio: Relogio,
) {
  const visitas = await tx.visitas.findMany({
    where: { leadId: p.leadId, produtoId: p.produtoId, status: 'agendada', dataHora: { gt: relogio.agora() } },
    select: { id: true },
  });
  for (const v of visitas) {
    await registrarEvento(
      tx,
      {
        tipo: 'alerta_visita_sem_qualificacao',
        entidade: 'Visitas',
        entidadeId: v.id,
        ator: 'sistema',
        dados: {
          produtoId: p.produtoId,
          status: p.status,
          requisitoNaoAtendido: p.compatibilidade.requisitoNaoAtendido,
          camposFaltando: p.compatibilidade.camposFaltando,
        },
      },
      relogio,
    );
  }
}

export type Interesse = { tipo: 'real'; sinais: SinalInteresse[] } | { tipo: 'curiosidade' };

export type ResultadoMarcacao =
  | { ok: true; status: StatusQualificacao }
  | { ok: false; motivo: 'sem_compatibilidade'; compatibilidade: Compatibilidade }
  | { ok: false; motivo: 'sinais_insuficientes'; orientacao: string };

const SINAIS_FORTES: SinalInteresse[] = ['prazo', 'recursos', 'motivacao'];
const SINAIS_SEM_RENDA: SinalInteresse[] = ['recursos', 'prazo'];

/**
 * Marcação do interesse real pelo modelo. "real" qualifica o lead se a compatibilidade bate e os
 * sinais seguem a regra do núcleo; "curiosidade" desfaz a marcação e volta para em_andamento,
 * mantendo os sinais para uma nova marcação.
 * Ao qualificar, o tenant do produto passa a ver o lead e, com a conversa, a primeira qualificação
 * depois da atribuição ativa gera o QualifiedLead (um por atribuição, em qualquer produto).
 */
export async function marcarInteresse(
  tx: Transacao,
  p: { leadId: string; produtoId: string; conversaId?: string; interesse: Interesse },
  relogio: Relogio,
): Promise<ResultadoMarcacao> {
  const agora = relogio.agora();
  const calculadas = await recalcularQualificacoes(tx, p.leadId, relogio, p.produtoId);
  const atual = calculadas[p.produtoId]!;
  const q = await tx.qualificacoes.findUniqueOrThrow({
    where: { leadId_produtoId: { leadId: p.leadId, produtoId: p.produtoId } },
  });

  if (p.interesse.tipo === 'curiosidade') {
    const status = q.status === 'qualificado' && q.origem !== 'manual' ? 'em_andamento' : q.status;
    await tx.qualificacoes.update({
      where: { id: q.id },
      data: { status, dataMarcacaoInteresse: null, saidaMarcacao: 'curiosidade', updatedAt: agora },
    });
    if (status !== q.status) await eventoStatus(tx, q.id, q.status, status, relogio);
    return { ok: true, status };
  }

  if (atual.compatibilidade.resultado !== 'compativel') {
    return { ok: false, motivo: 'sem_compatibilidade', compatibilidade: atual.compatibilidade };
  }
  const sinais = [...new Set(p.interesse.sinais)];
  const dados = await tx.dadosLead.findUnique({ where: { leadId: p.leadId } });
  const semRenda = !dados || (dados.renda === null && dados.rendaMinSm === null);
  const falta =
    sinais.length < 2
      ? 'São precisos pelo menos 2 sinais de interesse.'
      : !sinais.some((s) => SINAIS_FORTES.includes(s))
        ? 'Um dos sinais precisa ser prazo, recursos ou motivação.'
        : semRenda && !sinais.some((s) => SINAIS_SEM_RENDA.includes(s))
          ? 'Sem renda declarada, recursos ou prazo precisam estar entre os sinais.'
          : null;
  if (falta) return { ok: false, motivo: 'sinais_insuficientes', orientacao: falta };

  const status: StatusQualificacao = q.origem === 'manual' ? q.status : 'qualificado';
  await tx.qualificacoes.update({
    where: { id: q.id },
    data: { status, sinaisInteresse: sinais, dataMarcacaoInteresse: agora, saidaMarcacao: null, updatedAt: agora },
  });
  if (status !== q.status) await eventoStatus(tx, q.id, q.status, status, relogio, { sinais });
  if (status === 'qualificado') {
    await concederAcesso(tx, { leadId: p.leadId, produtoId: p.produtoId, motivo: 'qualificado' }, relogio);
    if (p.conversaId) {
      await marcarConversaReal(tx, p.conversaId, relogio); // quem qualificou conversou de fato (A47)
      await registrarEventoMeta(tx, p.conversaId, 'qualificacao', relogio);
    }
  }
  return { ok: true, status };
}

async function eventoStatus(
  tx: Transacao,
  qualificacaoId: string,
  de: StatusQualificacao,
  para: StatusQualificacao,
  relogio: Relogio,
  extra: Record<string, unknown> = {},
) {
  await registrarEvento(
    tx,
    {
      tipo: 'qualificacao_status',
      entidade: 'Qualificacoes',
      entidadeId: qualificacaoId,
      ator: 'agente',
      dados: { de, para, ...extra } as Prisma.InputJsonValue,
    },
    relogio,
  );
}

const num = (v: Prisma.Decimal | null | undefined) => (v === null || v === undefined ? null : Number(v));

export function paraCompatibilidade(
  d: Awaited<ReturnType<Transacao['dadosLead']['findUnique']>>,
  salarioMinimo: number,
): DadosParaCompatibilidade {
  if (!d) {
    return {
      finalidade: null,
      formaPagamento: null,
      renda: null,
      usoPretendido: null,
      regioes: [],
      prazoMeses: null,
      financiamento: null,
      possuiImovel: null,
    };
  }
  const renda = num(d.renda);
  const minSm = num(d.rendaMinSm);
  return {
    finalidade: d.finalidade,
    formaPagamento: d.formaPagamento,
    renda: d.rendaRecusada
      ? 'recusada'
      : minSm !== null
        ? { minSm, maxSm: num(d.rendaMaxSm) }
        : renda !== null
          ? { minSm: renda / salarioMinimo, maxSm: renda / salarioMinimo }
          : null,
    usoPretendido: d.usoPretendido,
    regioes: d.regioes,
    prazoMeses: d.prazoMeses,
    financiamento: d.financiamento,
    possuiImovel: d.possuiImovel,
  };
}

export async function produtoParaCompatibilidade(tx: Cliente | Transacao, produtoId: string) {
  const p = await tx.produtos.findUniqueOrThrow({
    where: { id: produtoId },
    include: { tipologias: true, categorias: true },
  });
  return {
    criterios: (p.criteriosQualificacao ?? { obrigatorios: [], condicionais: [] }) as unknown as CriteriosQualificacao,
    rendaMinima: num(p.rendaMinima),
    financiamentosAceitos: p.financiamentosAceitos,
    regioesAtendidas: p.regioesAtendidas,
    prazoMaximoMeses: p.prazoMaximoMeses,
    tipologias: p.tipologias.map((t) => ({ codigo: t.codigo, rendaMinima: num(t.rendaMinima) })),
    categorias: p.categorias.map((c) => ({
      codigo: c.codigo,
      tetoRendaSm: num(c.tetoRendaSm),
      usosPermitidos: c.usosPermitidos,
    })),
  };
}
