import type { ReactNode } from 'react';
import { indicadoresDoAtendimento, relogioDoSistema } from '@thrust/domain';
import { Indicadores } from '@/components/painel/indicadores';
import { Abas, type Aba } from '@/components/painel/navegacao';
import { db } from '../../../lib/db.ts';
import { exigirSessao } from '../../../lib/sessao.ts';
import { simuladorAtivo } from '../../../lib/simulador.ts';

export const dynamic = 'force-dynamic';

// Estrutura do Atendimento: título, indicadores do dia e as abas. Cada aba é uma rota, e a
// página de cada uma confere a sessão por conta própria.
export default async function LayoutAtendimento({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  const indicadores = await indicadoresDoAtendimento(db(), sessao.ctx, relogioDoSistema);
  const abas: Aba[] = [
    { href: '/atendimento/triagem', rotulo: 'Triagem' },
    { href: '/atendimento/conversas', rotulo: 'Conversas', aviso: 'handoffs' },
    { href: '/atendimento/visitas', rotulo: 'Visitas', aviso: 'visitas' },
    { href: '/atendimento/leads', rotulo: 'Leads', aviso: 'indicacoes' },
  ];
  if (simuladorAtivo()) abas.push({ href: '/atendimento/simulador', rotulo: 'Simulador' });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl leading-tight font-medium">Atendimento</h1>
        <p className="text-muted-foreground">Conversas ao vivo, do agente e da equipe.</p>
      </header>
      <Indicadores inicial={indicadores} />
      <Abas itens={abas} rotulo="Atendimento" />
      {children}
    </div>
  );
}
