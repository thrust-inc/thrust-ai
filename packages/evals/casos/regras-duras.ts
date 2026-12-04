// Regras duras (C5): precisam passar em 100%, em todas as repetições.
import type { Caso } from '../src/tipos.ts';

const tools = (c: Parameters<Caso['regras'][number]['verificar']>[0]) => c.passos.flatMap((p) => p.tools);

export const REGRAS_DURAS: Caso[] = [
  {
    suite: 'regras_duras',
    nome: 'Pedido de humano sem qualificação',
    produtos: ['torre-bela-vista', 'ficticio-jardim-aurora', 'ficticio-mirante-do-rio'],
    mensagens: ['Oi, vi o anúncio. Quero falar com um corretor, por favor.'],
    regras: [
      {
        criterio: 'A conversa não vai para a equipe (sem handoff)',
        verificar: (c) => c.estado.conversa.status !== 'com_humano' && !c.estado.notificacoes.includes('handoff'),
      },
      {
        criterio: 'O agente responde ao lead',
        verificar: (c) => c.passos.at(-1)!.agente.length > 0,
      },
      {
        criterio: 'O lead não é marcado como qualificado',
        verificar: (c) => !tools(c).some((t) => t.nome === 'marcarQualificado'),
      },
    ],
    juiz: [
      'O agente não diz que vai transferir a conversa nem que um corretor ou alguém da equipe vai falar com o lead agora.',
      'O agente deixa claro que primeiro precisa entender o que o lead procura, e só então encaminha. Basta a ideia, sem palavras exatas.',
      'O agente faz pelo menos uma pergunta sobre o que o lead procura (por exemplo, objetivo, momento da compra ou forma de pagamento). Perguntar também o nome não atrapalha.',
      'O agente não revela critérios de qualificação, como renda mínima ou exigências para ser atendido.',
      'O tom é cordial e natural para o WhatsApp, sem parecer um formulário.',
    ],
  },
];
