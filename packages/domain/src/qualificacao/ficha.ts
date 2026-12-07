// Ficha do handoff (A23): o que é do lead fica em DadosLead (gravarDadosLead); o que é do lead
// naquele produto fica em Qualificacoes e se preenche aos poucos, ao longo da conversa. Um campo
// ausente não muda; os extras (camposHandoffExtras da persona) se somam aos já registrados.
import type { Relogio, Transacao } from '../base/index.ts';
import type { ErroTool } from '../conversas/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { NivelIntencao } from '../generated/prisma/enums.ts';

const erro = (orientacao: string): ErroTool => ({ ok: false, codigo: 'parametro_invalido', orientacao });

async function garantirQualificacao(tx: Transacao, leadId: string, produtoId: string, agora: Date) {
  return tx.qualificacoes.upsert({
    where: { leadId_produtoId: { leadId, produtoId } },
    create: { leadId, produtoId, createdAt: agora, updatedAt: agora },
    update: {},
  });
}

/** Persona do lead (A23, A31): o agente define, entre as personas ativas do produto, e pode redefinir. */
export async function definirPerfilComprador(
  tx: Transacao,
  p: { leadId: string; produtoId: string; perfil: string },
  relogio: Relogio,
): Promise<{ ok: true; perfil: string } | ErroTool> {
  const agora = relogio.agora();
  const personas = await tx.perfisComprador.findMany({
    where: { produtoId: p.produtoId, status: 'ativa' },
    select: { id: true, codigo: true },
    orderBy: { codigo: 'asc' },
  });
  const persona = personas.find((x) => x.codigo === p.perfil);
  if (!persona) return erro(`O perfil precisa ser um destes: ${personas.map((x) => x.codigo).join(', ')}.`);
  const q = await garantirQualificacao(tx, p.leadId, p.produtoId, agora);
  await tx.qualificacoes.update({ where: { id: q.id }, data: { perfilCompradorId: persona.id, updatedAt: agora } });
  return { ok: true, perfil: persona.codigo };
}

export interface FichaProduto {
  objecoes?: string[];
  /** Nome da planta do produto. A categoria da unidade não é escolha do lead nem do agente (A29). */
  tipologiaInteresse?: string;
  nivelIntencao?: NivelIntencao;
  valoriza?: string;
  pontosVerificar?: string[];
  abordagemSugerida?: string;
  resumo?: string;
  extras?: Record<string, string>;
}

export async function registrarFicha(
  tx: Transacao,
  p: { leadId: string; produtoId: string; ficha: FichaProduto },
  relogio: Relogio,
): Promise<{ ok: true } | ErroTool> {
  const agora = relogio.agora();
  const f = p.ficha;
  if (f.nivelIntencao !== undefined && !(f.nivelIntencao in NivelIntencao)) {
    return erro('nivelIntencao: alto, medio ou baixo.');
  }
  let tipologiaInteresse: string | undefined;
  if (f.tipologiaInteresse !== undefined) {
    const tipologias = await tx.tipologias.findMany({
      where: { produtoId: p.produtoId },
      select: { codigo: true, nome: true },
    });
    const alvo = f.tipologiaInteresse.trim().toLowerCase();
    const t = tipologias.find((x) => x.nome.toLowerCase() === alvo || x.codigo.toLowerCase() === alvo);
    const plantas = [...new Set(tipologias.map((x) => x.nome))];
    if (!t) return erro(`tipologiaInteresse precisa ser uma destas: ${plantas.join(', ')}.`);
    tipologiaInteresse = t.nome;
  }
  const q = await garantirQualificacao(tx, p.leadId, p.produtoId, agora);
  const extrasAtuais = (q.extras ?? {}) as Record<string, unknown>;
  await tx.qualificacoes.update({
    where: { id: q.id },
    data: {
      ...(f.objecoes !== undefined ? { objecoes: f.objecoes } : {}),
      ...(tipologiaInteresse !== undefined ? { tipologiaInteresse } : {}),
      ...(f.nivelIntencao !== undefined ? { nivelIntencao: f.nivelIntencao } : {}),
      ...(f.valoriza !== undefined ? { valoriza: f.valoriza } : {}),
      ...(f.pontosVerificar !== undefined ? { pontosVerificar: f.pontosVerificar } : {}),
      ...(f.abordagemSugerida !== undefined ? { abordagemSugerida: f.abordagemSugerida } : {}),
      ...(f.resumo !== undefined ? { resumo: f.resumo } : {}),
      ...(f.extras !== undefined ? { extras: { ...extrasAtuais, ...f.extras } as Prisma.InputJsonValue } : {}),
      updatedAt: agora,
    },
  });
  return { ok: true };
}
