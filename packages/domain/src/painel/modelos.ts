// A aba Modelos do painel, fase 1 (docs/plan/modelos-de-atendimento.md, "Tela do modelo de
// atendimento"): a definição é mostrada como está no arquivo, e só as retomadas são editadas ali,
// gravadas no banco. Quem tem a permissão de gerir atendimento, que é da plataforma, vê e edita.
import { lerRetomadas, validarRetomadas, IDIOMA_TEMPLATES, type Retomada } from '../agendador/index.ts';
import type { DefinicaoModelo, ModelosDeAtendimento } from '../atendimento/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import { exigirPermissao } from './escopo.ts';

export type ModeloNaLista = { codigo: string; nome: string; versao: string; produtos: string[] };

export type ModeloAberto = ModeloNaLista & {
  /** A definição como está no arquivo. As opções que vêm do produto não estão resolvidas. */
  definicao: DefinicaoModelo;
  retomadas: Retomada[];
  /** Os templates aprovados nas contas do WhatsApp, pelo nome, para ligar a uma retomada. */
  templates: string[];
};

async function produtosPorModelo(db: Db, ctx: CtxUsuario): Promise<Map<string, string[]>> {
  const produtos = await db.cliente(ctx).produtos.findMany({
    where: { modeloAtendimento: { not: null }, status: 'ativo' },
    orderBy: { nome: 'asc' },
    select: { nome: true, modeloAtendimento: true },
  });
  const porModelo = new Map<string, string[]>();
  for (const p of produtos)
    porModelo.set(p.modeloAtendimento!, [...(porModelo.get(p.modeloAtendimento!) ?? []), p.nome]);
  return porModelo;
}

/** Os modelos lidos na subida, com os produtos ativos que usam cada um. */
export async function listarModelos(db: Db, ctx: CtxUsuario, modelos: ModelosDeAtendimento): Promise<ModeloNaLista[]> {
  exigirPermissao(ctx, 'atendimento.gerir');
  const produtos = await produtosPorModelo(db, ctx);
  return [...modelos.values()]
    .map((m) => ({
      codigo: m.definicao.codigo,
      nome: m.definicao.nome,
      versao: m.versao,
      produtos: produtos.get(m.definicao.codigo) ?? [],
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

const templatesAprovados = async (db: Db, ctx: CtxUsuario): Promise<string[]> => {
  const linhas = await db.cliente(ctx).templates.findMany({
    where: { statusAprovacao: 'aprovado', idioma: IDIOMA_TEMPLATES, corpo: { not: null } },
    distinct: ['nome'],
    orderBy: { nome: 'asc' },
    select: { nome: true },
  });
  return linhas.map((t) => t.nome);
};

export async function obterModelo(
  db: Db,
  ctx: CtxUsuario,
  codigo: string,
  modelos: ModelosDeAtendimento,
): Promise<ModeloAberto | null> {
  exigirPermissao(ctx, 'atendimento.gerir');
  const modelo = modelos.get(codigo);
  if (!modelo) return null;
  return {
    codigo,
    nome: modelo.definicao.nome,
    versao: modelo.versao,
    produtos: (await produtosPorModelo(db, ctx)).get(codigo) ?? [],
    definicao: modelo.definicao,
    retomadas: await lerRetomadas(db.cliente(ctx), codigo),
    templates: await templatesAprovados(db, ctx),
  };
}

export type ProblemaAoSalvar = {
  ordem: number;
  problema: 'prazo_invalido' | 'prazo_fora_de_ordem' | 'template_obrigatorio' | 'template_desconhecido' | 'formato';
};
export type ErroRetomadas =
  { ok: false; codigo: 'nao_encontrado' } | { ok: false; codigo: 'invalida'; problemas: ProblemaAoSalvar[] };

const textoOuNulo = (v: unknown): string | null | undefined =>
  v === undefined || v === null ? null : typeof v === 'string' ? v.trim() || null : undefined;

/** O que veio da tela, conferido no formato. Nulo no item que não tem a forma de uma retomada. */
function lerLista(lista: unknown): (Retomada | null)[] | null {
  if (!Array.isArray(lista)) return null;
  return lista.map((item: unknown) => {
    if (typeof item !== 'object' || item === null) return null;
    const { prazoMinutos, template, orientacao } = item as Record<string, unknown>;
    const t = textoOuNulo(template);
    const o = textoOuNulo(orientacao);
    if (typeof prazoMinutos !== 'number' || t === undefined || o === undefined) return null;
    return { prazoMinutos, template: t, orientacao: o };
  });
}

/**
 * Troca a lista de retomadas do modelo. As regras valem aqui, e não só na tela: prazos crescentes,
 * template em toda retomada acima de 24 horas, e template novo que esteja aprovado na conta. A lista
 * nova vale a partir da próxima passada do Agendador.
 */
export async function salvarRetomadas(
  db: Db,
  ctx: CtxUsuario,
  codigo: string,
  lista: unknown,
  modelos: ModelosDeAtendimento,
  relogio: Relogio,
): Promise<{ ok: true } | ErroRetomadas> {
  exigirPermissao(ctx, 'atendimento.gerir');
  if (!modelos.has(codigo)) return { ok: false, codigo: 'nao_encontrado' };
  const lidas = lerLista(lista);
  if (!lidas) return { ok: false, codigo: 'invalida', problemas: [] };
  const tortas = lidas.flatMap((r, i) => (r ? [] : [{ ordem: i + 1, problema: 'formato' as const }]));
  if (tortas.length) return { ok: false, codigo: 'invalida', problemas: tortas };
  const retomadas = lidas as Retomada[];
  // O template que a lista salva já traz não é conferido de novo: a configuração inicial entra antes
  // de os templates existirem na conta, e mudar um prazo não pode depender disso. O que é ligado
  // agora precisa estar aprovado.
  const aceitos = new Set([
    ...(await templatesAprovados(db, ctx)),
    ...(await lerRetomadas(db.cliente(ctx), codigo)).flatMap((r) => (r.template ? [r.template] : [])),
  ]);
  const problemas: ProblemaAoSalvar[] = [
    ...validarRetomadas(retomadas),
    ...retomadas.flatMap((r, i) =>
      r.template && !aceitos.has(r.template) ? [{ ordem: i + 1, problema: 'template_desconhecido' as const }] : [],
    ),
  ].sort((a, b) => a.ordem - b.ordem);
  if (problemas.length) return { ok: false, codigo: 'invalida', problemas };

  const agora = relogio.agora();
  await db.cliente(ctx).$transaction(async (tx) => {
    await tx.retomadas.deleteMany({ where: { modelo: codigo } });
    await tx.retomadas.createMany({
      data: retomadas.map((r, i) => ({
        modelo: codigo,
        ordem: i + 1,
        ...r,
        updatedBy: ctx.userId,
        createdAt: agora,
        updatedAt: agora,
      })),
    });
    await registrarEvento(
      tx,
      {
        tipo: 'retomadas_alteradas',
        entidade: 'ModelosDeAtendimento',
        entidadeId: codigo,
        ator: 'usuario',
        userId: ctx.userId,
        dados: { retomadas: retomadas.map((r) => ({ ...r })) },
      },
      relogio,
    );
  });
  return { ok: true };
}
