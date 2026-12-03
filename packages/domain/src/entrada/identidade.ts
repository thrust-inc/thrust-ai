// Identidade do lead (A10): busca por BSUID, depois por telefone, e completa o campo que falta.
// Nunca funde dois leads: se cada identificador aponta para um lead diferente, grava um alerta.
import type { Relogio, Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import type { Remetente } from '../canal/index.ts';

export async function resolverLead(tx: Transacao, de: Remetente, relogio: Relogio): Promise<{ id: string }> {
  if (!de.telefone && !de.bsuid) throw new Error('mensagem sem telefone nem BSUID');
  const agora = relogio.agora();
  const porBsuid = de.bsuid ? await tx.leads.findUnique({ where: { bsuid: de.bsuid } }) : null;
  const porTelefone = de.telefone ? await tx.leads.findUnique({ where: { telefone: de.telefone } }) : null;

  if (porBsuid && porTelefone && porBsuid.id !== porTelefone.id) {
    await registrarEvento(
      tx,
      {
        tipo: 'conflito_identidade',
        entidade: 'Leads',
        entidadeId: porBsuid.id,
        ator: 'sistema',
        dados: { leadIds: [porBsuid.id, porTelefone.id] },
      },
      relogio,
    );
    return porBsuid;
  }

  const lead = porBsuid ?? porTelefone;
  if (!lead) {
    return tx.leads.create({
      data: { telefone: de.telefone, bsuid: de.bsuid, nomePerfil: de.nomePerfil, createdAt: agora, updatedAt: agora },
      select: { id: true },
    });
  }

  const completar = {
    ...(!lead.telefone && de.telefone ? { telefone: de.telefone } : {}),
    ...(!lead.bsuid && de.bsuid ? { bsuid: de.bsuid } : {}),
    ...(de.nomePerfil && de.nomePerfil !== lead.nomePerfil ? { nomePerfil: de.nomePerfil } : {}),
  };
  if (Object.keys(completar).length > 0) {
    await tx.leads.update({ where: { id: lead.id }, data: { ...completar, updatedAt: agora } });
  }
  return lead;
}
