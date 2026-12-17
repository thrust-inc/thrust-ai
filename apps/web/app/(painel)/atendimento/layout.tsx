import type { ReactNode } from 'react';
import { Abas, type Aba } from '@/components/painel/navegacao';
import { exigirSessao } from '../../../lib/sessao.ts';
import { simuladorAtivo } from '../../../lib/simulador.ts';

export const dynamic = 'force-dynamic';

// Estrutura do Atendimento: título e abas, num cabeçalho baixo. Cada aba é uma rota, e a
// página de cada uma confere a sessão por conta própria.
export default async function LayoutAtendimento({ children }: { children: ReactNode }) {
  await exigirSessao();
  const abas: Aba[] = [
    { href: '/atendimento/hoje', rotulo: 'Hoje' },
    { href: '/atendimento/triagem', rotulo: 'Triagem' },
    { href: '/atendimento/conversas', rotulo: 'Conversas', aviso: 'handoffs' },
    { href: '/atendimento/visitas', rotulo: 'Visitas', aviso: 'visitas' },
    { href: '/atendimento/leads', rotulo: 'Leads', aviso: 'indicacoes' },
  ];
  if (simuladorAtivo()) abas.push({ href: '/atendimento/simulador', rotulo: 'Simulador' });

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl leading-8 font-medium">Atendimento</h1>
        <Abas itens={abas} rotulo="Atendimento" />
      </header>
      {children}
    </div>
  );
}
