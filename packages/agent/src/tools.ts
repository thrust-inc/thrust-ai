// Tools do agente. O modelo preenche só o que o schema mostra; os ids vêm do turno em curso.
import { responder, type Db, type Relogio, type TurnoEmCurso } from '@thrust/domain';
import type { DefinicaoTool } from './modelo.ts';

export type ContextoTool = { db: Db; relogio: Relogio; turno: TurnoEmCurso };

type Tool = DefinicaoTool & { executar(args: Record<string, unknown>, ctx: ContextoTool): Promise<unknown> };

const CATEGORIAS = ['fora_do_escopo', 'negociacao', 'juridico', 'pediu_humano', 'reclamacao'];

const tools: Tool[] = [
  {
    nome: 'responder',
    descricao: 'Envia uma mensagem de texto ao lead. É o único jeito de falar com ele.',
    parametros: {
      type: 'object',
      properties: {
        texto: { type: 'string', description: 'O texto da mensagem.' },
        categoria: {
          type: 'string',
          enum: CATEGORIAS,
          description: 'Opcional: o assunto quando ele foge do atendimento.',
        },
      },
      required: ['texto'],
      additionalProperties: false,
    },
    executar: (args, { db, relogio, turno }) =>
      responder(
        db,
        turno,
        {
          texto: typeof args.texto === 'string' ? args.texto : '',
          ...(typeof args.categoria === 'string' && CATEGORIAS.includes(args.categoria)
            ? { categoria: args.categoria }
            : {}),
        },
        relogio,
      ),
  },
];

export const TOOLS: readonly Tool[] = tools;
export const DEFINICOES_TOOLS: DefinicaoTool[] = tools.map(({ nome, descricao, parametros }) => ({
  nome,
  descricao,
  parametros,
}));
