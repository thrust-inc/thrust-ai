// Porta de e-mail: o DOMAIN diz o que enviar, e o adaptador (pacote email) envia.
export type MensagemEmail = { para: string; assunto: string; texto: string; html: string };

export type ResultadoEmail =
  | { status: 'enviada'; id: string }
  /** Recusa definitiva: repetir não adianta. */
  | { status: 'falhou'; codigoErro: string }
  /** Falha passageira: vale tentar de novo depois. */
  | { status: 'repetir'; codigoErro: string; esperaMinimaMs?: number };

export interface EmailSaida {
  enviar(mensagem: MensagemEmail): Promise<ResultadoEmail>;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const emUmaLinha = (texto: string) => texto.replace(/[\r\n\t]+/g, ' ').trim();

export type DadosDoConvite = { tenant: string; nome: string | null; link: string; validadeHoras: number };

/**
 * O e-mail do convite, em texto e em HTML. Não leva texto livre de quem convidou, e o que vem
 * do banco é escapado no HTML. O link vai inteiro e sem rastreamento: o token está no fragmento.
 */
export function montarEmailConvite(dados: DadosDoConvite): Omit<MensagemEmail, 'para'> {
  const tenant = emUmaLinha(dados.tenant);
  const saudacao = dados.nome ? `Olá, ${emUmaLinha(dados.nome)}.` : 'Olá,';
  const convite = `Você recebeu um convite para acessar o painel da Thrust como parte de ${tenant}.`;
  const instrucao = 'Para concluir o cadastro e criar a sua senha, abra o link abaixo:';
  const validade = `O link vale por ${dados.validadeHoras} horas e só pode ser usado uma vez. Se ele expirar, peça um novo convite a quem convidou você.`;
  const aviso = 'Se você não esperava este convite, ignore este e-mail.';

  const texto = [saudacao, convite, instrucao, dados.link, validade, aviso].join('\n\n');
  const link = escapar(dados.link);
  const html = [
    '<!doctype html>',
    '<html lang="pt-BR"><body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">',
    '<div style="max-width:480px;margin:0 auto;padding:32px;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px">',
    `<p style="margin:0 0 16px">${escapar(saudacao)}</p>`,
    `<p style="margin:0 0 16px">${escapar(convite)}</p>`,
    `<p style="margin:0 0 24px">${escapar(instrucao)}</p>`,
    `<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;padding:12px 24px;background:#1c1917;color:#ffffff;text-decoration:none;border-radius:999px">Concluir cadastro</a></p>`,
    `<p style="margin:0 0 16px;font-size:13px;color:#57534e;word-break:break-all">${link}</p>`,
    `<p style="margin:0 0 16px;font-size:13px;color:#57534e">${escapar(validade)}</p>`,
    `<p style="margin:0;font-size:13px;color:#57534e">${escapar(aviso)}</p>`,
    '</div></body></html>',
  ].join('\n');

  return { assunto: `Convite para acessar a Thrust: ${tenant}`, texto, html };
}
