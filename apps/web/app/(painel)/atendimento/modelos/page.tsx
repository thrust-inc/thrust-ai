// A aba Modelos, fase 1: o modelo de atendimento como está no arquivo da definição, para leitura,
// e as retomadas, que são editadas aqui e gravadas no banco.
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listarModelos, obterModelo, LIMITES_INTERATIVA, type DefinicaoModelo, type Objetivo } from '@thrust/domain';
import { cn } from '@/lib/utils';
import { db } from '../../../../lib/db.ts';
import { modelos } from '../../../../lib/modelos.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { Retomadas } from './retomadas.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Modelos — Thrust' };

const CARD = 'rounded-2xl border border-border bg-card shadow-soft';
const SECOES = [
  ['objetivos', 'Objetivos'],
  ['retomadas', 'Retomadas'],
  ['travas', 'Travas'],
  ['passagens', 'Passagens'],
  ['agendamento', 'Agendamento'],
  ['visita', 'Lembretes e resumo'],
  ['formulario', 'Formulário'],
  ['qualificacao', 'Qualificação'],
  ['orientacoes', 'Objeções e desvios'],
  ['regras', 'Regras de conteúdo'],
] as const;
const ROTULO_LEMBRETE = { vespera: 'Na véspera', duas_horas_antes: '2 horas antes' } as const;
const ROTULO_FONTE = {
  faixasRenda: 'as faixas de renda do produto',
  duvidasFrequentes: 'as dúvidas frequentes do produto',
};

/** Como o lead responde ao objetivo: o formato em que as opções saem no WhatsApp, ou texto livre. */
function comoResponde(o: Objetivo): string {
  if (o.opcoesDoProduto) {
    return `Opções: ${ROTULO_FONTE[o.opcoesDoProduto.fonte]}${o.aceitaOutraResposta ? ', ou texto livre' : ''}`;
  }
  if (!o.opcoes.length) return 'Texto livre';
  const cabeEmBotoes =
    o.opcoes.length <= LIMITES_INTERATIVA.botoes &&
    o.opcoes.every((x) => [...x.rotulo].length <= LIMITES_INTERATIVA.rotuloBotao);
  return `${cabeEmBotoes ? 'Botões' : 'Lista'}: ${o.opcoes.map((x) => x.rotulo).join(' · ')}`;
}

export default async function PaginaModelos({ searchParams }: { searchParams: Promise<{ modelo?: string }> }) {
  const sessao = await exigirSessao();
  if (!sessao.ctx.permissoes.includes('atendimento.gerir')) notFound();
  const lista = await listarModelos(db(), sessao.ctx, modelos());
  if (lista.length === 0) {
    return (
      <p className={`${CARD} px-6 py-14 text-center text-sm text-muted-foreground`}>Nenhum modelo de atendimento.</p>
    );
  }
  const pedido = (await searchParams).modelo;
  const modelo = await obterModelo(db(), sessao.ctx, pedido ?? lista[0]!.codigo, modelos());
  if (!modelo) notFound();
  const d = modelo.definicao;
  const objetivo = (chave: string) => d.objetivos.find((o) => o.chave === chave)?.titulo ?? chave;
  const secoesPresentes = new Set<string>(
    SECOES.map(([id]) => id).filter(
      (id) =>
        (id !== 'agendamento' || d.agendamento) &&
        (id !== 'visita' || d.lembretes.length > 0 || d.resumoDaVisita) &&
        (id !== 'formulario' || d.formulario),
    ),
  );
  const passagem = (motivo: string) => d.passagens.find((p) => p.motivo === motivo)?.descricao ?? motivo;

  return (
    <main className="space-y-6">
      {lista.length > 1 && (
        <nav aria-label="Modelos de atendimento" className="flex flex-wrap gap-2">
          {lista.map((m) => (
            <Link
              key={m.codigo}
              href={`/atendimento/modelos?modelo=${m.codigo}`}
              aria-current={m.codigo === modelo.codigo ? 'page' : undefined}
              className={cn(
                'rounded-full border px-4 py-2 text-sm',
                m.codigo === modelo.codigo ? 'border-foreground bg-foreground text-background' : 'border-border-strong',
              )}
            >
              {m.nome}
            </Link>
          ))}
        </nav>
      )}
      <header className="space-y-1.5">
        <p className="label-mono text-muted-foreground">Modelo de atendimento</p>
        <h2 className="font-display text-3xl leading-tight tracking-tight">{modelo.nome}</h2>
        <p className="text-sm text-muted-foreground">
          {modelo.produtos.length > 0
            ? `Usado por ${modelo.produtos.join(', ')}`
            : 'Nenhum produto ativo usa este modelo'}{' '}
          · definição <span className="font-mono">{modelo.versao}</span>
        </p>
        <p className="max-w-3xl rounded-lg bg-surface px-3.5 py-3 text-sm">
          Esta tela mostra o modelo como ele está no arquivo da definição. Só as retomadas são editadas aqui. O nome da
          agente, o tom e o ritmo são iguais em todo atendimento e não aparecem aqui.
        </p>
      </header>

      <nav aria-label="Seções do modelo" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {SECOES.filter(([id]) => secoesPresentes.has(id)).map(([id, nome]) => (
          <a
            key={id}
            href={`#secao-${id}`}
            className="py-1 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {nome}
          </a>
        ))}
      </nav>

      <Secao
        id="objetivos"
        titulo="Objetivos, em ordem"
        descricao="O que a agente precisa saber, na ordem em que pergunta. A fala é um exemplo de tom: a agente escreve com as palavras dela."
      >
        <ol className="divide-y divide-border">
          {d.objetivos.map((o, i) => (
            <li
              key={o.chave}
              className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.6fr)]"
            >
              <span className="label-mono text-muted-foreground">{i + 1}</span>
              <span>
                <span className="block font-medium">{o.titulo}</span>
                <span className="block text-sm text-muted-foreground">{o.dado}</span>
              </span>
              <span className="text-sm text-muted-foreground">{comoResponde(o)}</span>
              <span className="text-sm">{o.falaExemplo ? `“${o.falaExemplo}”` : ''}</span>
            </li>
          ))}
        </ol>
      </Secao>

      <Secao
        id="retomadas"
        titulo="Retomadas"
        marca="Editável"
        descricao="Quando a agente volta a falar com quem parou de responder. O prazo conta da última mensagem do lead. Com a janela de 24 horas aberta, ela escreve; depois disso, sai o template."
      >
        <Retomadas modelo={modelo.codigo} iniciais={modelo.retomadas} templates={modelo.templates} />
        <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
          Recebe retomada a conversa com pelo menos 3 objetivos respondidos, sem visita marcada e que não foi passada ao
          especialista. Quem não disse o nome não recebe retomada por template. Nada sai das 22h às 8h.
        </p>
      </Secao>

      <Secao
        id="travas"
        titulo="Travas"
        descricao="O que não pode acontecer antes de quê. O sistema garante, a agente não decide."
      >
        <Campos
          itens={d.travas.map((t) => [
            `${t.alvo === 'objetivo' ? objetivo(t.objetivo) : `Ferramenta ${t.ferramenta}`}, só depois de`,
            <Chips key="c" itens={t.depoisDe.map(objetivo)} />,
          ])}
          vazio="Sem travas."
        />
      </Secao>

      <Secao
        id="passagens"
        titulo="Passagens ao especialista"
        descricao="O que leva a conversa para a equipe. A agente não dispensa ninguém."
      >
        <Campos itens={passagensDe(d).map((p) => [p.descricao, p.origem])} vazio="Sem passagens." />
      </Secao>

      {d.agendamento && (
        <Secao
          id="agendamento"
          titulo="Agendamento"
          descricao="Quem marca a visita e o que o especialista lê ao marcar."
        >
          <Campos
            itens={[
              ['Quem confirma o horário', 'O especialista, pela aba Visitas ou pela conversa'],
              ['Passagem que pede o horário', passagem(d.agendamento.passagem)],
              ['Quando o lead pode ir', <Chips key="c" itens={d.agendamento.preferencia.map(objetivo)} />],
            ]}
          />
        </Secao>
      )}

      {(d.lembretes.length > 0 || d.resumoDaVisita) && (
        <Secao
          id="visita"
          titulo="Lembretes e resumo da visita"
          descricao="O que a agente diz antes da visita e o que o corretor lê antes de atender."
        >
          <Campos
            itens={[
              ...d.lembretes.map((l): [string, ReactNode] => [ROTULO_LEMBRETE[l.quando], l.orientacao]),
              ...(d.resumoDaVisita
                ? ([
                    ['Resumo para o corretor', <Chips key="c" itens={d.resumoDaVisita.campos.map((c) => c.rotulo)} />],
                    ['Na visita', d.resumoDaVisita.objetivoDaVisita],
                  ] satisfies [string, ReactNode][])
                : []),
            ]}
          />
        </Secao>
      )}

      {d.formulario && (
        <Secao
          id="formulario"
          titulo="Formulário"
          descricao="Como a agente trata quem chega pela mensagem pronta de um formulário. Quais formulários existem e o que cada um responde fica no catálogo do produto."
        >
          <Campos itens={[['Conduta', d.formulario.orientacao]]} />
        </Secao>
      )}

      <Secao id="qualificacao" titulo="Qualificação" descricao="O que conta como lead qualificado nos indicadores.">
        <Campos
          itens={[
            ['Qualificado quando respondeu', <Chips key="c" itens={d.qualificacao.map(objetivo)} />],
            ['E', 'nenhuma resposta levou ao especialista'],
          ]}
        />
      </Secao>

      <Secao id="orientacoes" titulo="Objeções e desvios" descricao="A conduta nas situações mais comuns.">
        <Campos itens={d.orientacoes.map((o) => [o.situacao, o.conduta])} vazio="Sem orientações." />
      </Secao>

      <Secao
        id="regras"
        titulo="Regras de conteúdo"
        descricao="O que a agente nunca diz. As palavras conferidas são verificadas pelo sistema antes do envio."
      >
        <ul className="divide-y divide-border">
          {d.regrasDeConteudo.map((r) => (
            <li key={r} className="py-3">
              {r}
            </li>
          ))}
        </ul>
        {d.validadores.palavrasProibidas.length > 0 && (
          <Campos
            itens={[['Palavras conferidas antes do envio', <Chips key="c" itens={d.validadores.palavrasProibidas} />]]}
          />
        )}
      </Secao>
    </main>
  );
}

/** Cada passagem com a origem dela: a resposta de um objetivo, a conclusão, ou a decisão da agente. */
function passagensDe(d: DefinicaoModelo): { descricao: string; origem: string }[] {
  const porResposta = new Set(
    d.objetivos.flatMap((o) => [...o.opcoes.map((x) => x.passagem), o.opcoesDoProduto?.passagem]).filter(Boolean),
  );
  return d.passagens.map((p) => ({
    descricao: p.descricao,
    origem: p.quando
      ? 'A agente decide'
      : p.motivo === d.aoConcluir
        ? 'Ao concluir os objetivos'
        : porResposta.has(p.motivo)
          ? 'Pela resposta'
          : 'O sistema decide',
  }));
}

function Secao({
  id,
  titulo,
  descricao,
  marca,
  children,
}: {
  id: string;
  titulo: string;
  descricao: string;
  marca?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={`secao-${id}`}
      aria-labelledby={`titulo-${id}`}
      className={cn(CARD, 'scroll-mt-4 space-y-4 p-5 sm:p-6', marca && 'border-foreground')}
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id={`titulo-${id}`} className="font-display text-xl leading-tight tracking-tight">
            {titulo}
          </h3>
          {marca && <span className="rounded-full bg-foreground px-3 py-1 text-xs text-background">{marca}</span>}
        </div>
        <p className="text-sm text-muted-foreground">{descricao}</p>
      </div>
      {children}
    </section>
  );
}

function Campos({ itens, vazio }: { itens: [string, ReactNode][]; vazio?: string }) {
  if (itens.length === 0) return vazio ? <p className="text-sm text-muted-foreground">{vazio}</p> : null;
  return (
    <dl className="divide-y divide-border">
      {itens.map(([rotulo, valor]) => (
        <div key={rotulo} className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <dt className="text-sm text-muted-foreground">{rotulo}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Chips({ itens }: { itens: string[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {itens.map((i) => (
        <span key={i} className="rounded-full bg-surface-strong px-3 py-1 text-sm">
          {i}
        </span>
      ))}
    </span>
  );
}
