// Mensagem pronta de formulário, como a do quiz: o lead chega pelo link do WhatsApp, sem anúncio,
// e a mensagem é a única fonte do que ele respondeu. Ela é lida por regra, contra os formulários
// que o catálogo de cada produto declara. A que o lead editou não bate, e segue o caminho normal.
import type { Relogio, Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import type { FormularioProduto } from '../catalogo/index.ts';
import { modeloDaConversa, type ModelosDeAtendimento } from './conversa.ts';
import { calcularAndamento } from './motor.ts';
import { registrarRespostaDoLead } from './registro.ts';
import { lerRespostas, lerSituacao, registrarResposta } from './respostas.ts';

export interface FormularioLido {
  formulario: string;
  resultado: string;
  /** O resultado do formulário já diz que a conversa é do especialista. */
  levaAoEspecialista: boolean;
  respostas: { chave: string; valor: string; anotacao: boolean }[];
}

/** Sem diferença de caixa nem de espaço: o WhatsApp e o teclado do lead mexem nos dois. */
const normal = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');

/** As respostas do meio da mensagem, uma por posição do formulário. Nulo se alguma não bate. */
function lerRespostasDoMeio(meio: string, formulario: FormularioProduto): FormularioLido['respostas'] | null {
  const trechos = meio
    .replace(/\.$/, '')
    .split(',')
    .map((t) => t.trim());
  if (trechos.length !== formulario.respostas.length) return null;
  const lidas: FormularioLido['respostas'] = [];
  for (const [i, resposta] of formulario.respostas.entries()) {
    const achado = resposta.trechos.find((t) => normal(t.texto) === trechos[i]);
    if (!achado) return null;
    lidas.push({ chave: resposta.chave, valor: achado.valor, anotacao: resposta.anotacao });
  }
  return lidas;
}

/** Lê a mensagem contra os formulários de um produto. Nulo quando ela não é de nenhum deles. */
export function lerMensagemDeFormulario(
  texto: string,
  formularios: readonly FormularioProduto[],
): FormularioLido | null {
  const mensagem = normal(texto);
  for (const formulario of formularios) {
    for (const m of formulario.mensagens) {
      const inicio = normal(m.inicio);
      const fim = normal(m.fim);
      if (mensagem.length < inicio.length + fim.length) continue;
      if (!mensagem.startsWith(inicio) || !mensagem.endsWith(fim)) continue;
      const respostas = lerRespostasDoMeio(
        mensagem.slice(inicio.length, mensagem.length - fim.length).trim(),
        formulario,
      );
      if (!respostas) continue;
      return {
        formulario: formulario.codigo,
        resultado: m.resultado,
        levaAoEspecialista: m.levaAoEspecialista === true,
        respostas,
      };
    }
  }
  return null;
}

/** A mensagem fala de um formulário respondido, seja ele conhecido ou não. */
export const citaFormulario = (texto: string) => /respondi\s+(o|ao)\s+formul[aá]rio/i.test(texto.normalize('NFC'));

export type FormularioDoTurno =
  | { reconhecido: false }
  | {
      reconhecido: true;
      produtoId: string;
      lido: FormularioLido;
      /** Os motivos de passagem que as respostas trazem: todos, para nenhum voltar a ser devido depois. */
      passagens: string[];
    };

/**
 * Procura, nas mensagens que o lead mandou neste turno, a mensagem pronta de um formulário de
 * algum produto ativo. Achando, a conversa passa a ser desse produto e as respostas ficam
 * registradas, como se o lead as tivesse dado na conversa. A mensagem que fala de formulário e
 * não é de nenhum fica registrada em Eventos, para a equipe ver.
 */
export async function reconhecerFormularioDoTurno(
  tx: Transacao,
  turn: { id: string; conversaId: string },
  modelos: ModelosDeAtendimento,
  relogio: Relogio,
): Promise<FormularioDoTurno> {
  const mensagens = await tx.mensagens.findMany({
    where: { turnId: turn.id, direcao: 'entrada', formulario: null, texto: { not: null } },
    orderBy: [{ dataWhatsapp: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, texto: true },
  });
  const candidatas = mensagens.filter((m) => citaFormulario(m.texto!));
  if (!candidatas.length) return { reconhecido: false };

  const produtos = await tx.produtos.findMany({
    where: { status: 'ativo' },
    orderBy: { createdAt: 'asc' },
    select: { id: true, formularios: true },
  });
  for (const mensagem of candidatas) {
    for (const produto of produtos) {
      const formularios = (produto.formularios ?? []) as unknown as FormularioProduto[];
      const lido = lerMensagemDeFormulario(mensagem.texto!, formularios);
      if (!lido) continue;
      const agora = relogio.agora();
      const conversa = await tx.conversas.update({
        where: { id: turn.conversaId },
        data: { produtoAtivoId: produto.id, updatedAt: agora },
        select: { leadId: true },
      });
      await tx.mensagens.update({
        where: { id: mensagem.id },
        data: { formulario: `${lido.formulario}:${lido.resultado}`, updatedAt: agora },
      });
      // Com o produto na conversa, o modelo dele já vem com as opções do produto, como as faixas de renda.
      const conduzido = await modeloDaConversa(tx, turn.conversaId, modelos);
      for (const r of lido.respostas) {
        const p = { conversaId: turn.conversaId, leadId: conversa.leadId, produtoId: produto.id, ...r };
        // O que é objetivo do modelo passa pelo registro do atendimento, com a qualificação. A
        // anotação, e a resposta que a definição não aceita, ficam gravadas como vieram.
        const registrada =
          conduzido && !r.anotacao ? (await registrarRespostaDoLead(tx, p, conduzido.modelo, relogio)).ok : false;
        if (!registrada) await registrarResposta(tx, p, relogio);
      }
      await registrarEvento(
        tx,
        {
          tipo: 'formulario_reconhecido',
          entidade: 'Conversas',
          entidadeId: turn.conversaId,
          ator: 'sistema',
          dados: { formulario: lido.formulario, resultado: lido.resultado, produtoId: produto.id },
        },
        relogio,
      );
      const passagens: string[] = [];
      if (conduzido) {
        const dadas = await lerRespostas(tx, turn.conversaId);
        const situacao = await lerSituacao(tx, turn.conversaId);
        for (;;) {
          const feitas = [...(situacao.passagensFeitas ?? []), ...passagens];
          const devida = calcularAndamento(conduzido.modelo.definicao, dadas, {
            ...situacao,
            passagensFeitas: feitas,
          }).passagem;
          if (!devida || devida.origem !== 'resposta') break;
          passagens.push(devida.motivo);
        }
      }
      return { reconhecido: true, produtoId: produto.id, lido, passagens };
    }
  }
  await registrarEvento(
    tx,
    { tipo: 'formulario_desconhecido', entidade: 'Conversas', entidadeId: turn.conversaId, ator: 'sistema' },
    relogio,
  );
  return { reconhecido: false };
}
