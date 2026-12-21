// Relatório das evals: um HTML único, com o CSS embutido e sem dependências, gerado a partir do
// banco. Mostra as suítes com a meta, os casos por produto e repetição, a conversa com o motivo do
// juiz e, com a execução anterior, o que mudou.
import type { ExecucaoEval, ResultadoEval } from '@thrust/domain';
import type { Passo, Verificacao } from './tipos.ts';

/**
 * Meta de cada suíte (C5): regras duras com 100%; as outras com 90%. A suíte do modelo MCMV é o
 * critério de pronto da etapa 2 do plano dos modelos de atendimento, e também precisa passar inteira.
 */
export function metaDaSuite(suite: string): number {
  return suite === 'regras_duras' || suite === 'mcmv' ? 1 : 0.9;
}

const NOMES_SUITES: Record<string, string> = {
  regras_duras: 'Regras duras',
  mcmv: 'Modelo MCMV',
  qualificacao: 'Qualificação',
  agendamento: 'Agendamento',
  nucleo_agnostico: 'Núcleo agnóstico',
  persona: 'Persona',
  marcacao_removida: 'Marcação removida',
  curiosidade: 'Curiosidade',
  conduta: 'Conduta',
  registro: 'Registro',
  estilo: 'Estilo',
};

export const nomeDaSuite = (suite: string) => NOMES_SUITES[suite] ?? suite;

export type ResumoSuite = { suite: string; passaram: number; total: number; meta: number; atingiu: boolean };

export function resumirSuites(resultados: ResultadoEval[]): ResumoSuite[] {
  const porSuite = agrupar(resultados, (r) => r.suite);
  return [...porSuite].map(([suite, rs]) => {
    const passaram = rs.filter((r) => r.passou).length;
    const meta = metaDaSuite(suite);
    return { suite, passaram, total: rs.length, meta, atingiu: passaram / rs.length >= meta };
  });
}

export function gerarRelatorio(ultima: ExecucaoEval, anterior?: ExecucaoEval): string {
  const suites = resumirSuites(ultima.resultados);
  const corpo = [
    cabecalho(ultima, anterior),
    `<div class="suites">${suites.map(cartaoSuite).join('')}</div>`,
    ...suites.map((s) => secaoSuite(s, ultima, anterior)),
  ].join('\n');
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Evals · ${esc(ultima.promptVersion)} · ${esc(dataHora(ultima.iniciadaEm))}</title>
<style>${CSS}</style>
</head>
<body>
<main>
${corpo}
</main>
</body>
</html>
`;
}

function cabecalho(e: ExecucaoEval, anterior?: ExecucaoEval): string {
  const duracao = e.terminadaEm
    ? `${Math.round((e.terminadaEm.getTime() - e.iniciadaEm.getTime()) / 60_000)} min`
    : 'não terminou';
  const t = e.tokens;
  const itens = [
    ['Prompt', e.promptVersion],
    ['Modelo do agente', e.modelo],
    ['Juiz', e.modeloJuiz],
    ['Commit', e.commit],
    ['Rodada por', e.rodadaPor],
    ['Duração', duracao],
    ['Tokens do agente', `${num(t.entrada)} de entrada (${num(t.cacheLido)} do cache), ${num(t.saida)} de saída`],
    ['Tokens do juiz', `${num(t.entradaJuiz)} de entrada, ${num(t.saidaJuiz)} de saída`],
  ];
  const comparacao = anterior
    ? `<p class="comparacao">Comparado com a execução de ${esc(dataHora(anterior.iniciadaEm))}, prompt ${esc(anterior.promptVersion)}, modelo ${esc(anterior.modelo)}.</p>`
    : '';
  return `<header>
<h1>Evals do agente</h1>
<p class="data">${esc(dataHora(e.iniciadaEm))}</p>
<dl>${itens.map(([k, v]) => `<div><dt>${esc(k!)}</dt><dd>${esc(v!)}</dd></div>`).join('')}</dl>
${comparacao}
</header>`;
}

function cartaoSuite(s: ResumoSuite): string {
  return `<a class="suite ${s.atingiu ? 'ok' : 'falha'}" href="#${esc(s.suite)}">
<span class="nome">${esc(nomeDaSuite(s.suite))}</span>
<span class="taxa">${pct(s.passaram / s.total)}</span>
<span class="detalhe">${s.passaram} de ${s.total} · meta ${pct(s.meta)}</span>
</a>`;
}

function secaoSuite(s: ResumoSuite, ultima: ExecucaoEval, anterior?: ExecucaoEval): string {
  const daSuite = ultima.resultados.filter((r) => r.suite === s.suite);
  const casos = agrupar(daSuite, (r) => r.caso);
  return `<section id="${esc(s.suite)}">
<h2>${esc(nomeDaSuite(s.suite))} <span class="${s.atingiu ? 'ok' : 'falha'}">${s.passaram}/${s.total}</span></h2>
${[...casos].map(([caso, rs]) => blocoCaso(caso, rs, anterior)).join('\n')}
</section>`;
}

function blocoCaso(caso: string, resultados: ResultadoEval[], anterior?: ExecucaoEval): string {
  const produtos = agrupar(resultados, (r) => r.produto);
  const linhas = [...produtos].map(([produto, rs]) => {
    const marcas = rs
      .sort((a, b) => a.repeticao - b.repeticao)
      .map((r) => `<span class="${r.passou ? 'ok' : 'falha'}">${r.passou ? '✓' : '✗'}</span>`)
      .join('');
    const antes = anterior?.resultados.filter((r) => r.caso === caso && r.produto === produto) ?? [];
    return `<tr><td>${esc(produto)}</td><td class="marcas">${marcas}</td><td>${variacao(antes, rs)}</td></tr>`;
  });
  const detalhes = resultados.map(detalheResultado).join('\n');
  return `<article class="caso">
<h3>${esc(caso)}</h3>
<table><tbody>${linhas.join('')}</tbody></table>
${detalhes}
</article>`;
}

function variacao(antes: ResultadoEval[], agora: ResultadoEval[]): string {
  if (!antes.length) return '';
  const taxa = (rs: ResultadoEval[]) => rs.filter((r) => r.passou).length / rs.length;
  const classe = taxa(agora) < taxa(antes) ? 'piorou' : taxa(agora) > taxa(antes) ? 'melhorou' : 'igual';
  const fracao = (rs: ResultadoEval[]) => `${rs.filter((r) => r.passou).length}/${rs.length}`;
  return `<span class="${classe}">${fracao(antes)} → ${fracao(agora)}</span>`;
}

function detalheResultado(r: ResultadoEval): string {
  const passos = (Array.isArray(r.conversa) ? r.conversa : []) as Passo[];
  const verificacoes = (Array.isArray(r.verificacoes) ? r.verificacoes : []) as Verificacao[];
  const conversa = passos
    .map((p) => {
      const tools = (p.tools ?? [])
        .map((t) => `<div class="tool">${esc(t.nome)} → ${esc(resumoResultado(t.resultado))}</div>`)
        .join('');
      const agente = (p.agente ?? []).map((m) => `<div class="msg agente">${esc(m)}</div>`).join('');
      const fora = (p.foraDeResponder ?? [])
        .map((t) => `<div class="tool">fora de responder, o lead não recebeu: ${esc(t)}</div>`)
        .join('');
      const turno = p.turno && p.turno !== 'ok' ? `<div class="tool">turno: ${esc(p.turno)}</div>` : '';
      return `<div class="msg lead">${esc(p.lead)}</div>${tools}${fora}${agente}${turno}`;
    })
    .join('');
  const lista = verificacoes
    .map(
      (v) => `<li class="${v.passou ? 'ok' : 'falha'}"><span class="marca">${v.passou ? '✓' : '✗'}</span>
<span class="tipo">${v.tipo === 'juiz' ? 'juiz' : 'regra'}</span> ${esc(v.criterio)}${
        v.motivo ? `<div class="motivo">${esc(v.motivo)}</div>` : ''
      }</li>`,
    )
    .join('');
  const erro = r.erro ? `<p class="erro">Erro do runner: ${esc(r.erro)}</p>` : '';
  return `<details${r.passou ? '' : ' open'}>
<summary><span class="${r.passou ? 'ok' : 'falha'}">${r.passou ? '✓' : '✗'}</span> ${esc(r.produto)} · repetição ${r.repeticao}</summary>
<div class="conversa">${conversa}</div>
<ul class="verificacoes">${lista}</ul>
${erro}
</details>`;
}

function resumoResultado(resultado: unknown): string {
  if (typeof resultado !== 'object' || resultado === null) return String(resultado);
  const r = resultado as { ok?: unknown; codigo?: unknown };
  if (r.ok === true) return 'ok';
  if (r.ok === false) return `recusada: ${String(r.codigo ?? 'erro')}`;
  return JSON.stringify(resultado).slice(0, 120);
}

function agrupar<T>(itens: T[], chave: (i: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of itens) m.set(chave(i), [...(m.get(chave(i)) ?? []), i]);
  return m;
}

function esc(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (n: number) => n.toLocaleString('pt-BR');
const dataHora = (d: Date) =>
  d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

const CSS = `
:root { --fundo: #f6f5f2; --cartao: #fff; --texto: #1f1f1d; --suave: #6b6a65; --linha: #e4e2dc;
  --ok: #1f7a4d; --ok-fundo: #e6f3ec; --falha: #b3261e; --falha-fundo: #fbeae8; --lead: #eef1f6; --agente: #e9f6ee; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--fundo); color: var(--texto);
  font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
main { max-width: 960px; margin: 0 auto; padding: 32px 20px 64px; }
h1 { font-size: 26px; margin: 0; }
h2 { font-size: 20px; margin: 40px 0 12px; display: flex; gap: 10px; align-items: baseline; }
h3 { font-size: 16px; margin: 0 0 8px; }
.data { color: var(--suave); margin: 2px 0 16px; }
dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px 24px; margin: 0; }
dl div { display: flex; gap: 8px; } dt { color: var(--suave); } dd { margin: 0; }
.comparacao { color: var(--suave); margin-top: 12px; }
.suites { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; margin-top: 24px; }
.suite { display: flex; flex-direction: column; padding: 14px 16px; border-radius: 10px; text-decoration: none;
  color: inherit; background: var(--cartao); border: 1px solid var(--linha); border-left: 5px solid; }
.suite.ok { border-left-color: var(--ok); } .suite.falha { border-left-color: var(--falha); }
.suite .taxa { font-size: 28px; font-weight: 600; } .suite .detalhe { color: var(--suave); font-size: 13px; }
.caso { background: var(--cartao); border: 1px solid var(--linha); border-radius: 10px; padding: 16px; margin-bottom: 12px; }
table { border-collapse: collapse; margin-bottom: 8px; } td { padding: 2px 16px 2px 0; }
.marcas span { font-weight: 700; margin-right: 4px; }
.ok { color: var(--ok); } .falha { color: var(--falha); }
.piorou { color: var(--falha); font-weight: 600; } .melhorou { color: var(--ok); font-weight: 600; } .igual { color: var(--suave); }
details { border-top: 1px solid var(--linha); padding: 8px 0; }
summary { cursor: pointer; }
.conversa { display: flex; flex-direction: column; gap: 6px; margin: 12px 0; }
.msg { max-width: 75%; padding: 8px 12px; border-radius: 12px; white-space: pre-wrap; }
.msg.lead { background: var(--lead); align-self: flex-start; }
.msg.agente { background: var(--agente); align-self: flex-end; }
.tool { align-self: flex-end; font: 12px ui-monospace, Menlo, monospace; color: var(--suave); }
.verificacoes { list-style: none; padding: 0; margin: 0; }
.verificacoes li { padding: 6px 10px; border-radius: 8px; margin-bottom: 4px; }
.verificacoes li.ok { background: var(--ok-fundo); color: var(--texto); }
.verificacoes li.falha { background: var(--falha-fundo); color: var(--texto); }
.verificacoes .marca { font-weight: 700; margin-right: 6px; }
.verificacoes .tipo { font-size: 12px; color: var(--suave); text-transform: uppercase; margin-right: 6px; }
.motivo { color: var(--suave); margin-top: 2px; }
.erro { color: var(--falha); }
`;
