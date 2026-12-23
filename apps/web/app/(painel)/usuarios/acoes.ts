// Chamadas das telas de usuários às rotas do painel, com a mensagem de cada erro.
import { toast } from 'sonner';

const MENSAGEM_DO_ERRO: Record<string, string> = {
  nao_encontrado: 'Não encontramos esse item. Atualize a página.',
  nome_invalido: 'Informe um nome válido.',
  nome_em_uso: 'Já existe um item com esse nome.',
  email_invalido: 'Informe um e-mail válido.',
  tipo_invalido: 'Escolha o tipo do cliente.',
  permissao_invalida: 'Uma das permissões não vale para este cliente.',
  permissao_excedente: 'Você só pode conceder, alterar ou retirar o que o seu próprio papel permite.',
  papel_invalido: 'Escolha um papel deste cliente.',
  papel_protegido: 'Este papel não pode ser alterado nem removido.',
  papel_em_uso: 'Há pessoas ou convites com este papel. Troque o papel deles antes de remover.',
  ja_e_usuario: 'Essa pessoa já faz parte deste cliente.',
  email_em_outro_tenant: 'Esse e-mail já pertence a outro cliente.',
  limite_de_convites: 'Você chegou ao limite de convites por hora. Tente mais tarde.',
  limite_de_envios: 'Este convite já foi enviado o máximo de vezes. Revogue e convide de novo.',
  aguarde_reenvio: 'Espere um minuto antes de reenviar.',
  ultimo_admin: 'O cliente precisa de pelo menos um administrador.',
  proprio_usuario: 'Você não pode mudar o seu próprio acesso.',
  origem_invalida: 'Recarregue a página e tente de novo.',
};

/** Chama a rota e avisa do erro. Devolve se deu certo. */
export async function chamar(
  caminho: string,
  metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  corpo?: unknown,
): Promise<boolean> {
  const r = await fetch(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json' },
    ...(metodo === 'DELETE' ? {} : { body: JSON.stringify(corpo ?? {}) }),
  }).catch(() => null);
  if (r?.ok) return true;
  const codigo = r ? ((await r.json().catch(() => ({}))) as { erro?: string }).erro : undefined;
  toast.error(
    (codigo && MENSAGEM_DO_ERRO[codigo]) ?? (r ? 'Não deu certo. Tente de novo.' : 'Sem conexão com o servidor.'),
  );
  return false;
}

export const ROTULO_DA_PERMISSAO: Record<string, string> = {
  'conversas.responder': 'Responder conversas',
  'conversas.assumir': 'Assumir conversas',
  'alertas.ver': 'Ver alertas',
  'usuarios.gerir': 'Gerir pessoas e convites',
  'papeis.gerir': 'Gerir papéis',
  'tenants.gerir': 'Gerir clientes',
  'atendimento.gerir': 'Gerir atendimento',
};

export const rotuloDaPermissao = (chave: string) => ROTULO_DA_PERMISSAO[chave] ?? chave;
