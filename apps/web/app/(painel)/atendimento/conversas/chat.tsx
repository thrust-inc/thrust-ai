'use client';
// CHAT da equipe: a lista à esquerda, com as conversas que esperam a equipe no topo, e a
// conversa aberta à direita. As duas são lidas de novo a cada poucos segundos (A18). A lista mora
// no layout da aba, e a conversa, na página: abrir outra conversa não refaz a lista.
// A lista tem um grupo para cada situação, e o último é a Triagem (A48), que começa fechado: é onde
// fica o volume, e ela nunca se mistura com as outras.
import type { EstadoTriagem } from '@thrust/domain';
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowUp, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Bolha, Digitando } from '@/components/painel/bolha';
import { Opcoes } from '@/components/painel/opcoes';
import { CabecalhoPainel } from '@/components/painel/cabecalho-painel';
import { EVENTO_AVISOS } from '@/components/painel/avisos';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { formatarDataHora, formatarHora, formatarTelefone } from '@/lib/formato';
import { avisoDaModeracao } from '@/lib/moderacao';
import { comoRespondeu, resumoDasOpcoes } from '@/lib/opcoes';
import { cn } from '@/lib/utils';
import { agrupar } from './grupos.ts';
import { estadosDo, FILTROS_TRIAGEM, naTriagem, ROTULO_TRIAGEM } from './paginas.ts';
import { MarcarVisita } from '../visitas/marcar-visita.tsx';
import { PainelDoLead } from './painel-do-lead.tsx';
import { alternarGrupo, usePreferencias } from './preferencias.ts';
import { ROTULO_STATUS, situacaoDaConversa, type Situacao } from './situacao.ts';
import type {
  ListaDoChatNaTela,
  TriagemNaTela,
  ConversaDaLista,
  ConversaDaTela,
  LeadDaTela,
  MensagemDaTela,
} from './tipos.ts';

const INTERVALO_LISTA_MS = 5000;
const INTERVALO_CONVERSA_MS = 3000;
const INTERVALO_LEAD_MS = 10_000;

const RAIZ = '/atendimento/conversas';
const TRIAGEM_VAZIA: TriagemNaTela = { conversas: [], pagina: 1, paginas: 1 };

const ROTULO_ORIGEM: Record<string, string> = {
  agente: 'Agente',
  humano: 'Equipe',
  sistema: 'Aviso automático',
  fallback: 'Fallback',
  template: 'Template',
};

const ROTULO_ENVIO: Record<string, string> = {
  pendente: 'na fila',
  enviando: 'enviando',
  enviada: 'enviada',
  falhou: 'falhou',
  incerta: 'sem confirmação',
};

const MENSAGEM_DO_ERRO: Record<string, string> = {
  janela_fechada: 'A janela de 24 horas fechou. A equipe volta a poder responder quando o lead escrever.',
  opt_out: 'O lead pediu para não receber mais mensagens.',
  estado_invalido: 'A conversa mudou de estado. A tela foi atualizada.',
  nao_encontrada: 'Conversa não encontrada.',
  parametro_invalido: 'A mensagem está vazia ou passa do limite do WhatsApp.',
  'sem permissão': 'Seu usuário não tem permissão para isso.',
};

const AVISO_DA_LIBERACAO: Record<string, string> = {
  responde_agora: 'O agente vai responder agora.',
  proxima_mensagem: 'O agente entra na próxima mensagem do lead.',
  janela_fechada: 'A janela de 24 horas fechou. O agente só responde quando o lead escrever.',
};

/** O texto para a equipe do erro que a rota devolveu, se for um conhecido. */
async function mensagemDoErro(r: Response): Promise<string | undefined> {
  const { erro } = (await r.json().catch(() => ({}))) as { erro?: string };
  return erro ? MENSAGEM_DO_ERRO[erro] : undefined;
}

/** A lista da aba mudou por uma ação na conversa aberta: a lista, que mora no layout, lê de novo. */
const EVENTO_LISTA = 'chat:lista-mudou';

/**
 * Lê de novo a cada intervalo, enquanto a aba está visível, e na hora em que a URL muda. Devolve o
 * valor, como ler na hora e se o valor já é o da URL atual.
 */
function usePolling<T>(url: string | null, intervaloMs: number, inicialValor: T, extrair: (corpo: unknown) => T) {
  const [lido, setLido] = useState({ url, valor: inicialValor });
  const extrairRef = useRef(extrair);
  extrairRef.current = extrair;
  const ler = useCallback(async () => {
    if (!url || document.hidden) return;
    const r = await fetch(url).catch(() => null);
    if (r?.ok) {
      const valor = extrairRef.current(await r.json());
      setLido({ url, valor });
    }
  }, [url]);
  // O servidor mandou outro valor inicial (uma navegação que refez a página): ele vale.
  useEffect(() => setLido({ url, valor: inicialValor }), [inicialValor]);
  useEffect(() => {
    void ler();
    const intervalo = setInterval(ler, intervaloMs);
    document.addEventListener('visibilitychange', ler);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', ler);
    };
  }, [ler, intervaloMs]);
  return [lido.valor, ler, lido.url === url] as const;
}

/**
 * A moldura do CHAT, com a lista à esquerda e a conversa (ou o convite para escolher uma) à direita.
 * Mora no layout da aba: abrir outra conversa não refaz a lista, e a rolagem fica.
 */
export function ListaDoChat({
  listaInicial,
  permissoes,
  children,
}: {
  listaInicial: ListaDoChatNaTela;
  permissoes: string[];
  children: ReactNode;
}) {
  const { id } = useParams<{ id?: string }>();
  const [dados, lerLista] = usePolling(
    '/api/conversas',
    INTERVALO_LISTA_MS,
    listaInicial,
    (c) => c as ListaDoChatNaTela,
  );
  // Só é lida com o grupo aberto.
  const [{ fechados, filtro }, mudarPreferencias] = usePreferencias();
  const triagemAberta = !fechados.includes('triagem');
  const [pagina, setPagina] = useState(1);
  const [triagem, lerTriagemDeNovo, triagemAtual] = usePolling(
    triagemAberta ? naTriagem('/api/triagem', { filtro, pagina }) : null,
    INTERVALO_LISTA_MS,
    TRIAGEM_VAZIA,
    (c) => c as TriagemNaTela,
  );
  const lerTudo = useCallback(async () => {
    await Promise.all([lerLista(), lerTriagemDeNovo()]);
  }, [lerLista, lerTriagemDeNovo]);
  useEffect(() => {
    const ler = () => void lerTudo();
    window.addEventListener(EVENTO_LISTA, ler);
    return () => window.removeEventListener(EVENTO_LISTA, ler);
  }, [lerTudo]);

  // O título da Triagem fica preso no pé, e o que ele abre, abaixo do que se vê: com a lista dela na
  // tela, rola uma vez até o grupo. Só para quem acabou de abrir: se ele já estava aberto quando a tela
  // veio, a lista começa do topo. Só a área da lista: scrollIntoView rolaria a página inteira.
  const rolagem = useRef<HTMLDivElement>(null);
  const inicioDaTriagem = useRef<HTMLDivElement>(null);
  const rolarAteTriagem = useRef(false);
  useEffect(() => {
    if (!triagemAberta || !triagemAtual || !rolarAteTriagem.current) return;
    rolarAteTriagem.current = false;
    const [area, inicio] = [rolagem.current, inicioDaTriagem.current];
    if (area && inicio) area.scrollTop += inicio.getBoundingClientRect().top - area.getBoundingClientRect().top;
  }, [triagemAberta, triagemAtual]);

  // O endereço da antiga aba Triagem chega com ?triagem=1: abre o grupo e limpa o endereço.
  const caminho = usePathname();
  const busca = useSearchParams();
  useEffect(() => {
    if (busca.get('triagem') !== '1') return;
    rolarAteTriagem.current = true;
    mudarPreferencias((p) => ({ ...p, fechados: p.fechados.filter((g) => g !== 'triagem') }));
    const resto = new URLSearchParams(busca);
    resto.delete('triagem');
    window.history.replaceState(null, '', resto.size > 0 ? `${caminho}?${resto}` : caminho);
  }, [busca, caminho, mudarPreferencias]);

  // Quem pode assumir manda a conversa para a Triagem (A49). As que já estão lá não têm o menu.
  const podeEnviarParaTriagem = permissoes.includes('conversas.assumir');
  async function enviarParaTriagem(conversaId: string) {
    const r = await fetch(`/api/conversas/${conversaId}/triagem`, { method: 'POST' }).catch(() => null);
    if (r?.ok) toast.success('A conversa foi para a Triagem.');
    else toast.error((r && (await mensagemDoErro(r))) ?? 'Não deu certo. Tente de novo.');
    await lerTudo();
  }

  const parametros = busca.size > 0 ? `?${busca}` : '';
  const daConversa = (c: ConversaDaLista) => ({
    conversa: c,
    aberta: c.id === id,
    href: `${RAIZ}/${c.id}${parametros}`,
  });
  const agora = new Date();
  const totalDaTriagem = contarNaTriagem(dados.triagem);

  return (
    // Em tela média ou maior, o CHAT ocupa a altura que sobra: 10.5rem são o cabeçalho do módulo, as
    // abas e as margens da página. Em tela pequena, a página rola e o CHAT enche a tela.
    <div className="grid h-[calc(100dvh-7rem)] min-h-[30rem] grid-cols-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-border bg-card shadow-soft md:h-[calc(100dvh-10.5rem)] md:grid-cols-[20rem_minmax(0,1fr)]">
      <aside
        aria-label="Lista de conversas"
        className={cn('flex min-h-0 min-w-0 flex-col border-border md:border-r', id && 'max-md:hidden')}
      >
        <h2 className="border-b border-border px-5 py-4 text-xl leading-tight">Conversas</h2>
        {/* Os títulos dos grupos são irmãos das listas, para cada um ficar preso no topo enquanto o
            grupo dele rola, e o da Triagem, no pé. */}
        <div ref={rolagem} role="region" aria-label="Lista por grupo" className="min-h-0 flex-1 overflow-y-auto">
          {agrupar(dados.conversas).map((g) => {
            const aberto = !fechados.includes(g.id);
            const situacoes = g.conversas.map((c) => situacaoDaConversa(c, agora));
            const esperando = situacoes.filter((s) => s.atencao).length;
            return (
              <Fragment key={g.id}>
                <TituloDoGrupo
                  rotulo={g.rotulo}
                  total={g.conversas.length}
                  nota={esperando > 0 ? `${esperando} esperando` : undefined}
                  aberto={aberto}
                  alternar={() => mudarPreferencias((p) => alternarGrupo(p, g.id))}
                />
                {aberto && g.conversas.length === 0 && <Vazio>{g.vazio}</Vazio>}
                {aberto && g.conversas.length > 0 && (
                  <ul className="divide-y divide-border border-b border-border">
                    {g.conversas.map((c, i) => (
                      <ItemDaLista
                        key={c.id}
                        {...daConversa(c)}
                        situacao={situacoes[i]!}
                        aoEnviarParaTriagem={
                          podeEnviarParaTriagem && c.status !== 'encerrada' ? () => enviarParaTriagem(c.id) : undefined
                        }
                      />
                    ))}
                  </ul>
                )}
              </Fragment>
            );
          })}

          <div ref={inicioDaTriagem} />
          <TituloDoGrupo
            rotulo="Triagem"
            total={totalDaTriagem}
            aberto={triagemAberta}
            alternar={() => {
              rolarAteTriagem.current = !triagemAberta;
              mudarPreferencias((p) => alternarGrupo(p, 'triagem'));
            }}
            noPe
          />
          {triagemAberta && (
            <>
              <div
                role="group"
                aria-label="Filtrar a triagem"
                className="flex justify-between gap-2 border-b border-border px-5"
              >
                {[{ id: undefined, rotulo: 'Todos' }, ...FILTROS_TRIAGEM].map((f) => (
                  <button
                    key={f.rotulo}
                    type="button"
                    aria-pressed={f.id === filtro}
                    onClick={() => {
                      setPagina(1);
                      mudarPreferencias((p) => ({ ...p, filtro: f.id }));
                    }}
                    className={cn(
                      '-mb-px min-h-11 cursor-pointer border-b-2 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      f.id === filtro
                        ? 'border-foreground font-semibold'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {f.rotulo}{' '}
                    <span className="font-normal text-muted-foreground tabular-nums">
                      {contarNaTriagem(dados.triagem, estadosDo(f.id))}
                    </span>
                  </button>
                ))}
              </div>
              {triagem.conversas.length === 0 && (
                <Vazio>
                  {!triagemAtual
                    ? 'Carregando…'
                    : filtro
                      ? 'Nenhuma conversa neste filtro.'
                      : 'Nenhuma conversa na triagem.'}
                </Vazio>
              )}
              {/* Até chegar a lista da URL, a anterior fica, apagada, no lugar. */}
              <ul
                aria-busy={!triagemAtual}
                className={cn('divide-y divide-border transition-opacity', !triagemAtual && 'opacity-50')}
              >
                {triagem.conversas.map((c) => (
                  <ItemDaLista
                    key={c.id}
                    {...daConversa(c)}
                    situacao={{ texto: ROTULO_TRIAGEM[c.triagem], atencao: false }}
                  />
                ))}
              </ul>
              {triagem.paginas > 1 && (
                <nav
                  aria-label="Páginas da triagem"
                  className="flex items-center justify-between border-t border-border px-3 py-2"
                >
                  <Seta rotulo="Página anterior" ir={triagem.pagina > 1 ? () => setPagina(triagem.pagina - 1) : null}>
                    <ChevronLeft strokeWidth={1.5} />
                  </Seta>
                  <span className="label-mono tabular-nums">
                    {triagem.pagina} de {triagem.paginas}
                  </span>
                  <Seta
                    rotulo="Próxima página"
                    ir={triagem.pagina < triagem.paginas ? () => setPagina(triagem.pagina + 1) : null}
                  >
                    <ChevronRight strokeWidth={1.5} />
                  </Seta>
                </nav>
              )}
            </>
          )}
        </div>
      </aside>
      {children}
    </div>
  );
}

/** O título de um grupo abre e fecha a lista dele. */
function TituloDoGrupo({
  rotulo,
  total,
  nota,
  aberto,
  alternar,
  noPe = false,
}: {
  rotulo: string;
  total: number;
  nota?: string;
  aberto: boolean;
  alternar: () => void;
  /** Fica à vista no pé da lista mesmo quando o grupo está abaixo do que aparece. */
  noPe?: boolean;
}) {
  return (
    <h3
      className={cn('sticky top-0 z-10 font-sans tracking-normal', noPe && 'bottom-0 shadow-[0_-1px_0_var(--border)]')}
    >
      <button
        type="button"
        aria-expanded={aberto}
        onClick={alternar}
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 border-b border-border bg-surface px-5 text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {rotulo} <span className="font-normal text-muted-foreground tabular-nums">{total}</span>
        {nota && (
          <span className="ml-auto flex items-center gap-1.5 text-xs font-normal">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />
            {nota}
          </span>
        )}
        <ChevronDown
          strokeWidth={1.5}
          className={cn('size-4 shrink-0 transition-transform', !nota && 'ml-auto', aberto && 'rotate-180')}
        />
      </button>
    </h3>
  );
}

function Vazio({ children }: { children: ReactNode }) {
  return <p className="border-b border-border px-5 py-5 text-sm text-muted-foreground">{children}</p>;
}

/** O lado direito sem conversa aberta. */
export function SemConversa() {
  return (
    <div className="hidden flex-col items-center justify-center gap-2 bg-surface/60 px-8 text-center md:flex">
      <p className="font-display text-2xl">Escolha uma conversa.</p>
      <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
        Quem espera a equipe há mais tempo fica no topo. Na Triagem, no pé da lista, estão os leads que ainda não
        conversaram de fato.
      </p>
    </div>
  );
}

/** A conversa aberta, lida de novo a cada poucos segundos. Mora na página da conversa. */
export function ConversaDoChat({
  conversaInicial,
  permissoes,
}: {
  conversaInicial: ConversaDaTela;
  permissoes: string[];
}) {
  const id = conversaInicial.id;
  const [conversa, lerConversa] = usePolling(
    `/api/conversas/${id}`,
    INTERVALO_CONVERSA_MS,
    conversaInicial,
    (c) => (c as { conversa: ConversaDaTela }).conversa,
  );
  const atualizar = useCallback(async () => {
    window.dispatchEvent(new Event(EVENTO_LISTA));
    await lerConversa();
  }, [lerConversa]);

  // Abrir a conversa marca os avisos de handoff dela como vistos, inclusive os que chegarem
  // com ela aberta.
  const naoVistos = conversa.avisosNaoVistos;
  useEffect(() => {
    if (naoVistos === 0) return;
    void fetch(`/api/conversas/${id}/vista`, { method: 'POST' }).then(() => {
      window.dispatchEvent(new Event(EVENTO_AVISOS));
      window.dispatchEvent(new Event(EVENTO_LISTA));
    });
  }, [id, naoVistos]);

  // O painel do lead mora na URL, para ficar aberto quando a conversa é lida de novo.
  const caminho = usePathname();
  const busca = useSearchParams();
  const comLead = busca.get('lead') === '1';
  const comOLead = (abrir: boolean) => {
    const p = new URLSearchParams(busca);
    if (abrir) p.set('lead', '1');
    else p.delete('lead');
    return p.size > 0 ? `?${p}` : '';
  };
  const mostrarLead = (abrir: boolean) => window.history.replaceState(null, '', `${caminho}${comOLead(abrir)}`);
  const [lead] = usePolling<LeadDaTela | null>(
    comLead ? `/api/conversas/${id}/lead` : null,
    INTERVALO_LEAD_MS,
    null,
    (c) => (c as { lead: LeadDaTela }).lead,
  );

  return (
    <div className="relative flex min-h-0 min-w-0">
      <Conversa
        conversa={conversa}
        permissoes={permissoes}
        voltar={`${RAIZ}${comOLead(false)}`}
        aoMudar={atualizar}
        abrirLead={() => mostrarLead(!comLead)}
      />
      {comLead && (
        <PainelDoLead
          lead={lead}
          conversaReal={conversa.conversaReal}
          fechar={() => mostrarLead(false)}
          rodape={
            // Quem marca a visita é quem responde ao lead, com a conversa com a equipe: marcar
            // suspende o roteiro do agente. Com visita marcada, a mudança é na aba Visitas.
            permissoes.includes('conversas.responder') &&
            conversa.status === 'com_humano' &&
            lead?.visitas.length === 0 && (
              <MarcarVisita conversaId={conversa.id} nome={conversa.lead.nome ?? 'lead'} aoMudar={atualizar} />
            )
          }
        />
      )}
    </div>
  );
}

/** Quantas conversas há nestes estados. Sem eles, na Triagem inteira. */
const contarNaTriagem = (contagem: Record<EstadoTriagem, number>, estados?: readonly EstadoTriagem[]) =>
  (estados ?? (Object.keys(contagem) as EstadoTriagem[])).reduce((soma, e) => soma + contagem[e], 0);

/** Seta de uma página para a outra. Sem ter para onde ir, fica desligada. */
function Seta({ ir, rotulo, children }: { ir: (() => void) | null; rotulo: string; children: ReactNode }) {
  return (
    <Button variant="ghost" size="icon-sm" disabled={!ir} aria-label={rotulo} onClick={ir ?? undefined}>
      {children}
    </Button>
  );
}

function ItemDaLista({
  conversa: c,
  aberta,
  href,
  situacao,
  aoEnviarParaTriagem,
}: {
  conversa: ConversaDaLista;
  aberta: boolean;
  href: string;
  /** O estado na triagem, com quem a conversa está ou há quanto tempo ela espera a equipe. */
  situacao: Situacao;
  /** Sem ela, o item não tem menu. */
  aoEnviarParaTriagem?: () => Promise<void>;
}) {
  return (
    <li className="group relative">
      <Link
        href={href}
        aria-current={aberta ? 'page' : undefined}
        className={cn('block space-y-1 px-5 py-3.5 transition-colors hover:bg-surface/60', aberta && 'bg-surface')}
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-semibold">{c.lead.nome ?? formatarTelefone(c.lead.telefone)}</span>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {formatarHora(c.ultimaAtividade)}
          </span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {c.ultimaMensagem?.direcao === 'saida' && 'Nós: '}
          {c.ultimaMensagem?.texto ?? 'Sem mensagens'}
        </span>
        <span className="flex items-center gap-2 text-xs">
          <span
            aria-hidden="true"
            className={cn('size-1.5 shrink-0 rounded-full', situacao.atencao ? 'bg-warning' : 'bg-border-strong')}
          />
          {/* O tempo de espera pode virar o minuto entre o servidor e o navegador. */}
          <span suppressHydrationWarning>{situacao.texto}</span>
          {c.avisosNaoVistos > 0 && (
            <span
              className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground tabular-nums"
              aria-label={`${c.avisosNaoVistos} ${c.avisosNaoVistos === 1 ? 'aviso não visto' : 'avisos não vistos'}`}
            >
              {c.avisosNaoVistos}
            </span>
          )}
        </span>
      </Link>
      {aoEnviarParaTriagem && (
        // Fora do link, para abrir o menu sem abrir a conversa. Aparece com o mouse em cima do item,
        // como no WhatsApp, e também com o foco do teclado.
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Ações da conversa"
              className="absolute right-3 bottom-2.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
            >
              <ChevronDown strokeWidth={1.5} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void aoEnviarParaTriagem()}>Enviar para triagem</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

function Conversa({
  conversa,
  permissoes,
  voltar,
  aoMudar,
  abrirLead,
}: {
  conversa: ConversaDaTela;
  permissoes: string[];
  /** Endereço da lista de onde a conversa foi aberta. */
  voltar: string;
  aoMudar: () => Promise<unknown>;
  /** Abre ou fecha o painel do lead. */
  abrirLead: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const rolagem = useRef<HTMLDivElement>(null);
  const comEquipe = conversa.status === 'com_humano';
  const podeAssumir = permissoes.includes('conversas.assumir');
  const podeResponder = permissoes.includes('conversas.responder');

  const total = conversa.mensagens.length;
  useEffect(() => {
    // Rola só a área das mensagens: scrollIntoView rolaria a página inteira.
    const area = rolagem.current;
    if (area) area.scrollTop = area.scrollHeight;
  }, [total, conversa.id]);

  /** A resposta da rota, ou nulo se a ação foi recusada. */
  async function acao(caminho: string, corpo?: unknown): Promise<Record<string, unknown> | null> {
    setOcupado(true);
    const r = await fetch(`/api/conversas/${conversa.id}/${caminho}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo ?? {}),
    }).catch(() => null);
    if (!r?.ok) toast.error((r && (await mensagemDoErro(r))) ?? 'Não deu certo. Tente de novo.');
    const feito = r?.ok ? ((await r.json().catch(() => ({}))) as Record<string, unknown>) : null;
    await aoMudar();
    setOcupado(false);
    return feito;
  }

  async function liberar() {
    const r = await acao('liberar');
    const aviso = r && AVISO_DA_LIBERACAO[String(r.agente)];
    if (aviso) toast.success(aviso);
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault();
    if (!texto.trim() || ocupado) return;
    if (await acao('mensagens', { texto })) setTexto('');
  }

  function aoTeclar(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void enviar();
    }
  }

  const bloqueio = !comEquipe
    ? conversa.status === 'ativa'
      ? conversa.noPortao
        ? 'O lead ainda responde às perguntas da triagem. Libere para o agente ou assuma para responder.'
        : 'O agente está respondendo esta conversa. Assuma para responder.'
      : 'Conversa encerrada. Ela reabre quando o lead escrever.'
    : !conversa.janelaAberta
      ? 'A janela de 24 horas fechou. A equipe volta a poder responder quando o lead escrever.'
      : !podeResponder
        ? 'Seu usuário não tem permissão para responder.'
        : null;

  const estado = [
    conversa.status === 'ativa' && conversa.noPortao ? 'Na triagem' : ROTULO_STATUS[conversa.status],
    conversa.produto,
    conversa.janelaFechaEm &&
      (conversa.janelaAberta
        ? `janela até ${formatarDataHora(conversa.janelaFechaEm)}`
        : `janela fechou ${formatarDataHora(conversa.janelaFechaEm)}`),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Conversa">
      <CabecalhoPainel
        titulo={
          <button
            type="button"
            onClick={abrirLead}
            title="Ver a qualificação do lead"
            className="cursor-pointer rounded-sm underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {conversa.lead.nome ?? 'Lead sem nome'}
          </button>
        }
        estado={
          <>
            <span className="font-mono">{formatarTelefone(conversa.lead.telefone)}</span> · {estado}
          </>
        }
        className="max-md:px-3"
      >
        <Button asChild variant="ghost" size="icon-sm" className="order-first md:hidden">
          <Link href={voltar} aria-label="Voltar para a lista">
            <ArrowLeft strokeWidth={1.5} />
          </Link>
        </Button>
        {podeAssumir && conversa.status === 'ativa' && conversa.noPortao && (
          <Button size="sm" variant="outline" disabled={ocupado} onClick={liberar}>
            Liberar<span className="max-sm:hidden"> para o agente</span>
          </Button>
        )}
        {podeAssumir && conversa.status === 'ativa' && (
          <Button size="sm" disabled={ocupado} onClick={() => acao('assumir')}>
            Assumir
          </Button>
        )}
        {podeAssumir && comEquipe && (
          <Button size="sm" variant="outline" disabled={ocupado} onClick={() => acao('devolver')}>
            Devolver<span className="max-sm:hidden"> ao agente</span>
          </Button>
        )}
      </CabecalhoPainel>

      <div ref={rolagem} aria-live="polite" className="min-h-0 flex-1 overflow-y-auto p-4 md:px-6">
        <div className="flex min-h-full flex-col justify-end gap-2">
          {conversa.mensagens.map((m, i) => (
            <Mensagem
              key={m.id}
              conversaId={conversa.id}
              mensagem={m}
              resposta={comoRespondeu(conversa.mensagens, i)}
              buscarMidia={(midiaId) => acao(`midias/${midiaId}/buscar`)}
            />
          ))}
          {conversa.digitando && <Digitando lado="nosso" />}
        </div>
      </div>

      {bloqueio ? (
        <p className="border-t border-border px-5 py-4 text-sm text-muted-foreground" role="status">
          {bloqueio}
        </p>
      ) : (
        <form onSubmit={enviar} className="flex items-end gap-2 border-t border-border p-3">
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={aoTeclar}
            rows={1}
            placeholder="Responder ao lead"
            aria-label="Resposta ao lead"
            className="max-h-40 min-h-10 resize-none rounded-2xl"
          />
          <Button type="submit" size="icon" aria-label="Enviar" disabled={!texto.trim() || ocupado}>
            <ArrowUp strokeWidth={1.5} />
          </Button>
        </form>
      )}
    </section>
  );
}

function Mensagem({
  conversaId,
  mensagem: m,
  resposta,
  buscarMidia,
}: {
  conversaId: string;
  mensagem: MensagemDaTela;
  /** Como o lead respondeu a uma mensagem com opções: tocou ou escreveu. */
  resposta: string | null;
  buscarMidia: (midiaId: string) => Promise<unknown>;
}) {
  if (m.interna) {
    return (
      <p className="label-mono self-center rounded-md bg-surface-strong/70 px-2 py-1 text-[10px] text-muted-foreground">
        {m.texto}
      </p>
    );
  }
  const nossa = m.direcao === 'saida';
  const rodape = nossa
    ? [
        ROTULO_ORIGEM[m.origem] ?? m.origem,
        formatarHora(m.data),
        m.status && (ROTULO_ENVIO[m.status] ?? m.status),
        m.opcoes && resumoDasOpcoes(m.opcoes),
      ]
        .filter(Boolean)
        .join(' · ')
    : [formatarHora(m.data), resposta].filter(Boolean).join(' · ');
  return (
    <Bolha
      lado={nossa ? 'nosso' : 'deles'}
      rodape={rodape}
      opcoes={m.opcoes && <Opcoes opcoes={m.opcoes} lado={nossa ? 'nosso' : 'deles'} />}
      anexo={m.midias.map((midia) => (
        <Midia key={midia.id} conversaId={conversaId} midia={midia} buscar={() => buscarMidia(midia.id)} />
      ))}
    >
      {m.texto ?? '[mensagem sem texto]'}
    </Bolha>
  );
}

const AVISO_MIDIA = 'label-mono rounded-md bg-surface-strong/70 px-2 py-1 text-[10px] text-muted-foreground';

/**
 * A imagem ou o áudio da mensagem. O endereço é o da rota do painel, que confere o acesso e leva ao
 * arquivo. A imagem não é carregada com a conversa: a mensagem mostra a descrição, e quem quiser ver
 * o arquivo clica, e ao lado do botão vai o aviso do que a Moderation marcou no arquivo. Vídeo,
 * documento e figurinha não são guardados, e a mensagem fica só com o marcador. O áudio ou a imagem
 * que o turno não guardou, porque o Controle pulou o agente, a equipe busca na Meta se quiser.
 */
/** O arquivo que o turno não guardou: o botão pede a busca na Meta, e a tela mostra como ela anda. */
function BuscaDaMidia({
  estado,
  buscar,
}: {
  estado: NonNullable<MensagemDaTela['midias'][number]['busca']>;
  buscar: () => Promise<unknown>;
}) {
  const [pedindo, setPedindo] = useState(false);
  if (estado === 'buscando' || pedindo) {
    return <span className={AVISO_MIDIA}>buscando o arquivo na Meta…</span>;
  }
  if (estado === 'expirada') return <span className={AVISO_MIDIA}>o arquivo expirou na Meta</span>;
  const pedir = async () => {
    setPedindo(true);
    await buscar();
    setPedindo(false);
  };
  const botao = (rotulo: string) => (
    <button type="button" onClick={pedir} className={cn(AVISO_MIDIA, 'cursor-pointer underline')}>
      {rotulo}
    </button>
  );
  if (estado === 'falhou') {
    return (
      <span className="flex flex-wrap items-center gap-1.5">
        <span className={AVISO_MIDIA}>a busca do arquivo falhou</span>
        {botao('tentar de novo')}
      </span>
    );
  }
  return botao('buscar o arquivo na Meta');
}

function Midia({
  conversaId,
  midia,
  buscar,
}: {
  conversaId: string;
  midia: MensagemDaTela['midias'][number];
  buscar: () => Promise<unknown>;
}) {
  const [falhou, setFalhou] = useState(false);
  const [aberta, setAberta] = useState(false);
  if (!midia.disponivel) return midia.busca ? <BuscaDaMidia estado={midia.busca} buscar={buscar} /> : null;
  const endereco = `/api/conversas/${conversaId}/midias/${midia.id}`;
  if (falhou) {
    return (
      <a href={endereco} target="_blank" rel="noreferrer" className={cn(AVISO_MIDIA, 'underline')}>
        o arquivo não abriu aqui: abrir em outra aba
      </a>
    );
  }
  if (midia.tipo === 'imagem' && !aberta) {
    const aviso = avisoDaModeracao(midia);
    return (
      <span className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setAberta(true)} className={cn(AVISO_MIDIA, 'cursor-pointer underline')}>
          ver imagem
        </button>
        {aviso && (
          <span role="note" className={cn(AVISO_MIDIA, aviso.tom === 'alerta' && 'bg-destructive/10 text-destructive')}>
            {aviso.texto}
          </span>
        )}
      </span>
    );
  }
  if (midia.tipo === 'imagem') {
    return (
      <a href={endereco} target="_blank" rel="noreferrer" aria-label="Abrir a imagem em outra aba">
        {/* Arquivo privado, atrás de um redirecionamento com sessão: o otimizador de imagem não o alcança. */}
        <img
          src={endereco}
          alt="Imagem enviada pelo lead"
          onError={() => setFalhou(true)}
          className="max-h-72 max-w-full rounded-xl border border-border object-contain"
        />
      </a>
    );
  }
  if (midia.tipo === 'audio') {
    return (
      <audio
        controls
        preload="none"
        src={endereco}
        onError={() => setFalhou(true)}
        aria-label="Áudio enviado pelo lead"
        className="h-10 w-72 max-w-full"
      />
    );
  }
  return null;
}
