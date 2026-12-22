// API do simulador: o lead escreve (POST) e a tela lê a conversa (GET). A mensagem entra pelo
// mesmo caminho do webhook: EventosEntrada e o job processarEvento.
import {
  CTX_SISTEMA,
  lerIdDaOpcao,
  obterConversaDoLead,
  registrarEventoEntrada,
  relogioDoSistema,
} from '@thrust/domain';
import { payloadSimulador, PHONE_NUMBER_ID_SIMULADOR } from '@thrust/channel';
import { db } from '../../../lib/db.ts';
import { sessaoOuRecusa } from '../../../lib/sessao.ts';
import { simuladorAtivo, telefoneValido } from '../../../lib/simulador.ts';

export const dynamic = 'force-dynamic';

const naoEncontrado = () => new Response(null, { status: 404 });

export async function GET(req: Request) {
  const { recusa } = await sessaoOuRecusa();
  if (recusa) return recusa;
  if (!simuladorAtivo()) return naoEncontrado();
  const telefone = new URL(req.url).searchParams.get('telefone');
  if (!telefoneValido(telefone)) return Response.json({ erro: 'telefone inválido' }, { status: 400 });
  const conversa = await obterConversaDoLead(db(), { phoneNumberId: PHONE_NUMBER_ID_SIMULADOR, telefone });
  return Response.json({ conversa });
}

export async function POST(req: Request) {
  const { recusa } = await sessaoOuRecusa();
  if (recusa) return recusa;
  if (!simuladorAtivo()) return naoEncontrado();
  const corpo = (await req.json().catch(() => null)) as {
    telefone?: unknown;
    nome?: unknown;
    texto?: unknown;
    sourceId?: unknown;
    opcaoId?: unknown;
  } | null;
  if (!corpo || !telefoneValido(corpo.telefone) || typeof corpo.texto !== 'string' || !corpo.texto.trim()) {
    return Response.json({ erro: 'informe telefone e texto' }, { status: 400 });
  }
  // O toque numa opção chega com o id dela, como no WhatsApp; o texto é o rótulo.
  const opcaoId = corpo.opcaoId ?? null;
  if (opcaoId !== null && (typeof opcaoId !== 'string' || !lerIdDaOpcao(opcaoId))) {
    return Response.json({ erro: 'opção inválida' }, { status: 400 });
  }
  // O número do simulador existe em WaAccounts como qualquer número da Thrust.
  await db()
    .cliente(CTX_SISTEMA)
    .waAccounts.upsert({
      where: { phoneNumberId: PHONE_NUMBER_ID_SIMULADOR },
      create: { wabaId: PHONE_NUMBER_ID_SIMULADOR, phoneNumberId: PHONE_NUMBER_ID_SIMULADOR },
      update: {},
    });
  const sourceId = typeof corpo.sourceId === 'string' && corpo.sourceId.trim() ? corpo.sourceId.trim() : null;
  const payload = payloadSimulador({
    telefone: corpo.telefone,
    nome: typeof corpo.nome === 'string' && corpo.nome.trim() ? corpo.nome.trim() : null,
    texto: corpo.texto,
    data: new Date(),
    ...(sourceId ? { referral: { sourceId } } : {}),
    ...(opcaoId ? { opcaoId } : {}),
  });
  await registrarEventoEntrada(db(), payload, relogioDoSistema);
  return Response.json({ ok: true });
}
