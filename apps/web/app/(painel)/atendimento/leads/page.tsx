import { listarLeads, relogioDoSistema } from '@thrust/domain';
import { Atualizar } from '@/components/painel/atualizar';
import { formatarTelefone } from '@/lib/formato';
import { db } from '../../../../lib/db.ts';
import { modelos } from '../../../../lib/modelos.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { ListaDeLeads, type LinhaDeLead } from './lista.tsx';
import { formatarEspera } from '../conversas/situacao.ts';
import { motivoDaPassagem, passoDoLead, ROTULO_ETAPA } from './passo.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Leads — Thrust' };

export default async function PaginaLeads() {
  const sessao = await exigirSessao();
  const agora = relogioDoSistema.agora();
  const leads = await listarLeads(db(), sessao.ctx, relogioDoSistema, modelos());
  const linhas = leads.map((l): LinhaDeLead => ({
    id: l.lead.id,
    conversaId: l.conversaId,
    nome: l.lead.nome ?? 'Lead sem nome',
    telefone: formatarTelefone(l.lead.telefone),
    produto: l.produto,
    etapa: l.etapa,
    rotuloEtapa: ROTULO_ETAPA[l.etapa],
    qualificado: l.qualificado,
    comEquipe: l.status === 'com_humano',
    motivo: motivoDaPassagem(l.passagem),
    quandoPassou: l.passagem
      ? `${formatarEspera(l.passagem.em, agora)}${l.status === 'com_humano' ? '' : ' · devolvida ao agente'}`
      : null,
    passo: passoDoLead(l, agora),
  }));
  return (
    <main>
      <Atualizar />
      <ListaDeLeads leads={linhas} />
    </main>
  );
}
