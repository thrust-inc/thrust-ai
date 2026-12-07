import type { ReactNode } from 'react';
import { Funnel_Display, Funnel_Sans, Geist_Mono } from 'next/font/google';
import './globals.css';

// As três famílias do site gothrust.com.br. O next/font baixa no build e serve do próprio
// painel, então o navegador não pede nada ao Google.
const funnelDisplay = Funnel_Display({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  variable: '--font-funnel-display',
});
const funnelSans = Funnel_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  variable: '--font-funnel-sans',
});
const geistMono = Geist_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-geist-mono' });

export const metadata = { title: 'Thrust — atendimento' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${funnelDisplay.variable} ${funnelSans.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
