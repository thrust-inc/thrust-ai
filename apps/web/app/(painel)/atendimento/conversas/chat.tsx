'use client';
// CHAT da equipe: a lista à esquerda, com as conversas que esperam a equipe no topo, e a
// conversa aberta à direita. As duas são lidas de novo a cada poucos segundos (A18).
// A mesma tela serve às abas Conversas e Triagem (A48): mudam a lista e o que fica acima dela.
import type { EstadoTriagem } from '@thrust/domain';
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Bolha, Digitando } from '@/components/painel/bolha';
import { CabecalhoPainel } from '@/components/painel/cabecalho-painel';
import { EVENTO_AVISOS } from '@/components/painel/avisos';
import { Ponto } from '@/components/painel/ponto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatarDataHora, formatarHora, formatarTelefone, inicial } from '@/lib/formato';
import { avisoDaModeracao } from '@/lib/moderacao';
import { cn } from '@/lib/utils';
import { comFiltro, contarPorFiltro, filtrarConversas, FILTROS, lerFiltro, type Filtro } from './filtros.ts';
import { ESTADOS, naTriagem } from './paginas.ts';
import type { ListaDaAba, ConversaDaLista, ConversaDaTela, MensagemDaTela } from './tipos.ts';

const INTERVALO_LISTA_MS = 5000;
const INTERVALO_CONVERSA_MS = 3000;

const ABAS = {
  conversas: {
    titulo: 'Conversas',
    caminho: '/atendimento/conversas',
    api: '/api/conversas',
    vazia: 'Nenhuma conversa ainda.',
    dica: 'As que estão com a equipe ficam no topo da lista, com o número de avisos que ninguém abriu.',
  },
  triagem: {
    titulo: 'Triagem',
    caminho: '/atendimento/triagem',
    api: '/api/triagem',
    vazia: 'Nenhuma conversa na triagem.',
    dica: 'Aqui ficam os leads que ainda não conversaram de fato. Quando a conversa vira real, ela passa para a aba Conversas.',
  },
} as const;

const ROTULO_STATUS: Record<ConversaDaLista['status'], string> = {
  ativa: 'Com o agente',
  com_humano: 'Com a equipe',
  encerrada: 'Encerrada',
};

const ROTULO_ORIGEM: Record<string, string> = {
  agente: 'agente',
  humano: 'equipe',
  sistema: 'aviso automático',
  fallback: 'fallback',
  template: 'template',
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

/** Lê de novo a cada intervalo, enquanto a aba está visível. Devolve como ler na hora. */
function usePolling<T>(url: string | null, intervaloMs: number, inicialValor: T, extrair: (corpo: unknown) => T) {
  const [valor, setValor] = useState(inicialValor);
  const extrairRef = useRef(extrair);
  extrairRef.current = extrair;
  const ler = useCallback(async () => {
    if (!url || document.hidden) return;
    const r = await fetch(url).catch(() => null);
    if (r?.ok) setValor(extrairRef.current(await r.json()));
  }, [url]);
  useEffect(() => {
    setValor(inicialValor);
    const intervalo = setInterval(ler, intervaloMs);
    document.addEventListener('visibilitychange', ler);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', ler);
    };
    // O valor inicial vem do servidor a cada navegação: troca junto com a URL.
  }, [url, intervaloMs, ler]);
  return [valor, ler] as const;
}

export function Chat({
  aba,
  estado,
  listaInicial,
  conversaInicial,
  permissoes,
}: {
  aba: keyof typeof ABAS;
  /** O filtro da Triagem, que vem da URL e já foi aplicado na lista. */
  estado?: EstadoTriagem;
  listaInicial: ListaDaAba;
  conversaInicial: ConversaDaTela | null;
  permissoes: string[];
}) {
  const id = conversaInicial?.id ?? null;
  const { titulo, caminho: raiz, api, vazia, dica } = ABAS[aba];
  const ehTriagem = aba === 'triagem';
  const [dados, lerLista] = usePolling(
    naTriagem(api, { estado, pagina: listaInicial.pagina }),
    INTERVALO_LISTA_MS,
    listaInicial,
    (c) => c as ListaDaAba,
  );
  const lista = dados.conversas;
  const [conversa, lerConversa] = usePolling(
    id ? `/api/conversas/${id}` : null,
    INTERVALO_CONVERSA_MS,
    conversaInicial,
    (c) => (c as { conversa: ConversaDaTela }).conversa,
  );
  const atualizar = useCallback(() => Promise.all([lerLista(), lerConversa()]), [lerLista, lerConversa]);

  // Abrir a conversa marca os avisos de handoff dela como vistos, inclusive os que chegarem
  // com ela aberta.
  const naoVistos = conversa?.avisosNaoVistos ?? 0;
  useEffect(() => {
    if (!id || naoVistos === 0) return;
    void fetch(`/api/conversas/${id}/vista`, { method: 'POST' }).then(() => {
      window.dispatchEvent(new Event(EVENTO_AVISOS));
      void lerLista();
    });
  }, [id, naoVistos, lerLista]);

  // O filtro mora na URL. Trocar pelo histórico não refaz a página no servidor.
  const caminho = usePathname();
  const filtro = lerFiltro(useSearchParams().get('filtro'));
  const filtrar = (f: Filtro) => window.history.replaceState(null, '', comFiltro(caminho, f));
  const contagem = contarPorFiltro(lista);
  const visiveis = ehTriagem ? lista : filtrarConversas(lista, filtro);
  const pagina = dados.pagina ?? 1;
  const paginas = dados.paginas ?? 1;
  // O filtro ou a página seguem no endereço de quem abre uma conversa e volta para a lista.
  const endereco = (c: string) => (ehTriagem ? naTriagem(c, { estado, pagina }) : comFiltro(c, filtro));

  // Assumida, a conversa deixa a Triagem: a tela vai com ela para a aba Conversas.
  const router = useRouter();
  const aoAssumir = () => {
    if (ehTriagem && id) router.push(`${ABAS.conversas.caminho}/${id}`);
  };

  return (
    <div className="grid h-[min(42rem,calc(100dvh-7rem))] min-h-[30rem] grid-cols-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-border bg-card shadow-soft md:grid-cols-[20rem_minmax(0,1fr)]">
      <aside
        aria-label="Lista de conversas"
        className={cn('flex min-h-0 min-w-0 flex-col border-border md:border-r', conversa && 'max-md:hidden')}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-xl leading-tight">{titulo}</h2>
          {ehTriagem && <span className="label-mono tabular-nums">{dados.total ?? 0}</span>}
          {!ehTriagem && contagem.humano > 0 && (
            <span className="label-mono flex items-center gap-1.5">
              <Ponto tom="atencao" />
              {contagem.humano} com a equipe
            </span>
          )}
        </div>
        {!ehTriagem && (
          <div role="group" aria-label="Filtrar conversas" className={FAIXA_DE_FILTROS}>
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={f.id === filtro}
                onClick={() => filtrar(f.id)}
                className={pilula(f.id === filtro)}
              >
                {f.rotulo}
                <Contagem ativo={f.id === filtro} valor={contagem[f.id]} />
              </button>
            ))}
          </div>
        )}
        {ehTriagem && (
          <nav aria-label="Filtrar a triagem" className={FAIXA_DE_FILTROS}>
            {[{ id: undefined, rotulo: 'Todos' }, ...ESTADOS].map((e) => (
              <Link
                key={e.rotulo}
                href={naTriagem(raiz, { estado: e.id })}
                aria-current={e.id === estado ? 'true' : undefined}
                className={pilula(e.id === estado)}
              >
                {e.rotulo}
                <Contagem ativo={e.id === estado} valor={contarNaTriagem(dados.contagem, e.id)} />
              </Link>
            ))}
          </nav>
        )}
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {visiveis.length === 0 && (
            <li className="px-5 py-14 text-center text-sm text-muted-foreground">
              {lista.length === 0 && !estado ? vazia : 'Nenhuma conversa neste filtro.'}
            </li>
          )}
          {visiveis.map((c) => (
            <ItemDaLista
              key={c.id}
              conversa={c}
              aberta={c.id === id}
              href={endereco(`${raiz}/${c.id}`)}
              rotulo={ehTriagem ? ROTULO_TRIAGEM[c.triagem] : ROTULO_STATUS[c.status]}
            />
          ))}
        </ul>
        {paginas > 1 && (
          <nav
            aria-label="Páginas da triagem"
            className="flex items-center justify-between border-t border-border px-3 py-2"
          >
            <Seta href={pagina > 1 ? naTriagem(raiz, { estado, pagina: pagina - 1 }) : null} rotulo="Página anterior">
              <ChevronLeft strokeWidth={1.5} />
            </Seta>
            <span className="label-mono tabular-nums">
              {pagina} de {paginas}
            </span>
            <Seta
              href={pagina < paginas ? naTriagem(raiz, { estado, pagina: pagina + 1 }) : null}
              rotulo="Próxima página"
            >
              <ChevronRight strokeWidth={1.5} />
            </Seta>
          </nav>
        )}
      </aside>

      {conversa ? (
        <Conversa
          conversa={conversa}
          permissoes={permissoes}
          voltar={endereco(raiz)}
          aoMudar={atualizar}
          aoAssumir={aoAssumir}
        />
      ) : (
        <div className="hidden flex-col items-center justify-center gap-2 bg-surface/60 px-8 text-center md:flex">
          <p className="font-display text-2xl">Escolha uma conversa.</p>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{dica}</p>
        </div>
      )}
    </div>
  );
}

const FAIXA_DE_FILTROS = 'flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2.5';

const pilula = (ativo: boolean) =>
  cn(
    'flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 text-xs tracking-tight transition-colors',
    ativo
      ? 'border-primary bg-primary text-primary-foreground'
      : 'border-border text-foreground/70 hover:bg-surface hover:text-foreground',
  );

function Contagem({ ativo, valor }: { ativo: boolean; valor: number }) {
  return (
    <span className={cn('tabular-nums', ativo ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{valor}</span>
  );
}

const ROTULO_TRIAGEM = Object.fromEntries(ESTADOS.map((e) => [e.id, e.rotulo])) as Record<EstadoTriagem, string>;

const contarNaTriagem = (contagem: ListaDaAba['contagem'], estado?: EstadoTriagem) =>
  ESTADOS.reduce((soma, e) => soma + (!estado || e.id === estado ? (contagem?.[e.id] ?? 0) : 0), 0);

/** Seta de uma página para a outra. Sem endereço, não há para onde ir. */
function Seta({ href, rotulo, children }: { href: string | null; rotulo: string; children: ReactNode }) {
  return href ? (
    <Button asChild variant="ghost" size="icon-sm">
      <Link href={href} aria-label={rotulo}>
        {children}
      </Link>
    </Button>
  ) : (
    <Button variant="ghost" size="icon-sm" disabled aria-label={rotulo}>
      {children}
    </Button>
  );
}

function ItemDaLista({
  conversa: c,
  aberta,
  href,
  rotulo,
}: {
  conversa: ConversaDaLista;
  aberta: boolean;
  href: string;
  /** O estado na triagem ou com quem a conversa está. */
  rotulo: string;
}) {
  const comEquipe = c.status === 'com_humano';
  return (
    <li>
      <Link
        href={href}
        aria-current={aberta ? 'page' : undefined}
        className={cn(
          'flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-surface/60',
          aberta && 'bg-surface',
          comEquipe && !aberta && 'bg-warning-surface/40',
        )}
      >
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm text-primary-foreground">
          {inicial(c.lead.nome)}
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-medium">{c.lead.nome ?? formatarTelefone(c.lead.telefone)}</span>
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
              {formatarHora(c.ultimaAtividade)}
            </span>
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {c.ultimaMensagem?.direcao === 'saida' && 'Nós: '}
            {c.ultimaMensagem?.texto ?? 'Sem mensagens'}
          </span>
          <span className="flex items-center gap-1.5 pt-0.5">
            <Badge variant={comEquipe ? 'warning' : 'secondary'}>{rotulo}</Badge>
            {c.avisosNaoVistos > 0 && (
              <span
                className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground tabular-nums"
                aria-label={`${c.avisosNaoVistos} ${c.avisosNaoVistos === 1 ? 'aviso não visto' : 'avisos não vistos'}`}
              >
                {c.avisosNaoVistos}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

function Conversa({
  conversa,
  permissoes,
  voltar,
  aoMudar,
  aoAssumir,
}: {
  conversa: ConversaDaTela;
  permissoes: string[];
  /** Endereço da lista de onde a conversa foi aberta. */
  voltar: string;
  aoMudar: () => Promise<unknown>;
  aoAssumir: () => void;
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
    if (!r?.ok) {
      const codigo = r ? ((await r.json().catch(() => ({}))) as { erro?: string }).erro : undefined;
      toast.error((codigo && MENSAGEM_DO_ERRO[codigo]) ?? 'Não deu certo. Tente de novo.');
    }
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
    <section className="flex min-h-0 min-w-0 flex-col" aria-label="Conversa">
      <CabecalhoPainel
        avatar={inicial(conversa.lead.nome)}
        titulo={
          <>
            {conversa.lead.nome ?? 'Lead sem nome'}{' '}
            <span className="font-mono text-xs font-normal text-muted-foreground">
              {formatarTelefone(conversa.lead.telefone)}
            </span>
          </>
        }
        estado={estado}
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
          <Button size="sm" disabled={ocupado} onClick={async () => (await acao('assumir')) && aoAssumir()}>
            Assumir
          </Button>
        )}
        {podeAssumir && comEquipe && (
          <Button size="sm" variant="outline" disabled={ocupado} onClick={() => acao('devolver')}>
            Devolver<span className="max-sm:hidden"> ao agente</span>
          </Button>
        )}
      </CabecalhoPainel>

      <div ref={rolagem} aria-live="polite" className="min-h-0 flex-1 overflow-y-auto bg-surface/60 p-4 md:px-6">
        <div className="flex min-h-full flex-col justify-end gap-2">
          {conversa.mensagens.map((m) => (
            <Mensagem
              key={m.id}
              conversaId={conversa.id}
              mensagem={m}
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
  buscarMidia,
}: {
  conversaId: string;
  mensagem: MensagemDaTela;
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
    ? [ROTULO_ORIGEM[m.origem] ?? m.origem, formatarHora(m.data), m.status && (ROTULO_ENVIO[m.status] ?? m.status)]
        .filter(Boolean)
        .join(' · ')
    : formatarHora(m.data);
  return (
    <Bolha
      lado={nossa ? 'nosso' : 'deles'}
      rodape={rodape}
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
