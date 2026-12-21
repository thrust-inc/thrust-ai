// Produto completo (A24): o produto só fica ativo quando traz o que o agente precisa para atender.
// Sem ativação não há campanha, o agente não recebe lead do produto e não o indica a leads de
// outros anúncios. O que falta bloqueia; o que o agente contorna ("o especialista confirma") avisa.
import type { CargaProduto } from './arquivo.ts';

export interface ProdutoCompleto {
  completo: boolean;
  faltando: string[];
  avisos: string[];
}

export class ErroProdutoIncompleto extends Error {
  readonly faltando: string[];
  constructor(codigo: string, faltando: string[]) {
    super(`o produto ${codigo} não pode ficar ativo, falta: ${faltando.join('; ')}`);
    this.name = 'ErroProdutoIncompleto';
    this.faltando = faltando;
  }
}

/** Política sem resposta: nenhum valor preenchido e nenhum texto para o cliente. */
const politicaSemResposta = (p: CargaProduto['politicas'][number]) =>
  p.textoCliente === null && Object.values(p.valor).every((v) => v === null || (Array.isArray(v) && v.length === 0));

export function avaliarProdutoCompleto(c: CargaProduto): ProdutoCompleto {
  const faltando: string[] = [];
  const avisos: string[] = [];
  const { produto } = c;

  if (!produto.endereco) faltando.push('endereço');
  if (!produto.cidade) faltando.push('cidade');
  if (!produto.uf) faltando.push('UF');
  if (!c.tipologias.length) faltando.push('pelo menos uma tipologia');
  if (!c.categorias.length) faltando.push('pelo menos uma categoria de unidade');
  for (const cat of c.categorias) {
    if (!cat.usosPermitidos.length) faltando.push(`usos permitidos da categoria ${cat.codigo}`);
  }
  // No produto conduzido por um modelo de atendimento, a recusa da renda é conduzida pelo modelo.
  if (!produto.modeloAtendimento && !produto.faixasRenda.some((f) => f.recusa)) {
    faltando.push('faixa de renda "prefiro não informar"');
  }
  if (!produto.criteriosQualificacao.obrigatorios.length) faltando.push('critérios de qualificação');
  if (!c.janelas.length) faltando.push('pelo menos uma janela de visita');
  if (!produto.formatosAtendimento.length) faltando.push('pelo menos um formato de atendimento');
  if (!c.personas.some((p) => p.padrao)) faltando.push('persona padrão');
  if (!c.notas.some((n) => n.titulo === 'preco_a_partir_de' && n.texto)) faltando.push('preço "a partir de"');

  const semResposta = new Set(c.politicas.filter(politicaSemResposta).map((p) => p.tipo));
  for (const tipo of semResposta) avisos.push(`política ${tipo} sem resposta`);
  for (const n of c.notas) {
    if (n.texto) continue;
    avisos.push(n.tipo === 'objecao' ? `objeção ${n.tema} sem resposta` : `${n.tipo} ${n.titulo} sem texto`);
  }
  if (!produto.rotuloAtendente) avisos.push('rótulo do atendente vazio: o agente diz "especialista"');
  const temPolitica = new Set(c.politicas.map((p) => p.tipo));
  for (const p of c.personas) {
    for (const tipo of Object.keys(p.instrucoesPorPolitica)) {
      if (tipo === 'geral') continue;
      if (semResposta.has(tipo as never) || !temPolitica.has(tipo as never)) {
        avisos.push(`persona ${p.codigo}: a instrução de ${tipo} depende de uma política sem resposta`);
      }
    }
  }
  return { completo: faltando.length === 0, faltando, avisos };
}
