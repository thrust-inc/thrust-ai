import { TAMANHO_MINIMO_SENHA } from '@thrust/domain';
import { lerSessao } from '../../lib/sessao.ts';
import { Marca } from '@/components/painel/marca';
import { BotaoSair } from '../sair.tsx';
import { Formulario } from './formulario.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Concluir cadastro — Thrust', robots: { index: false, follow: false } };

// Página pública, aberta pelo link do e-mail. O token fica no fragmento do endereço, que o
// navegador não envia ao servidor: quem o lê é o formulário, no navegador.
export default async function PaginaConvite() {
  const { sessao, semVinculo } = await lerSessao();
  const conectado = Boolean(sessao) || semVinculo;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-5 py-12">
      <Marca className="text-[2.25rem]" />
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="border-b border-border px-6 py-5">
          <h1 className="text-2xl leading-tight">Concluir cadastro</h1>
        </div>
        {conectado ? (
          <div className="space-y-4 px-6 py-6">
            <p className="text-sm leading-relaxed text-muted-foreground">
              Você já está conectado ao painel{sessao ? ` como ${sessao.email}` : ''}. Para usar este convite, saia e
              abra de novo o link do e-mail.
            </p>
            <BotaoSair comTexto />
          </div>
        ) : (
          <Formulario tamanhoMinimoSenha={TAMANHO_MINIMO_SENHA} />
        )}
      </div>
    </main>
  );
}
