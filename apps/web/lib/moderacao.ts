// O aviso que o CHAT mostra ao lado de "ver imagem", a partir do que a Moderation marcou no arquivo.
// As categorias da Moderation vêm em inglês, com subcategoria depois da barra ("violence/graphic").

const ROTULO_CATEGORIA: Record<string, string> = {
  harassment: 'assédio',
  hate: 'ódio',
  illicit: 'conteúdo ilícito',
  'self-harm': 'autolesão',
  sexual: 'conteúdo sexual',
  violence: 'violência',
};

export type AvisoModeracao = { tom: 'alerta' | 'neutro'; texto: string };

/** Null quando a imagem passou pela Moderation e nada foi marcado. */
export function avisoDaModeracao(midia: { moderada: boolean; moderacao: string[] }): AvisoModeracao | null {
  if (!midia.moderada) return { tom: 'neutro', texto: 'imagem não verificada' };
  if (midia.moderacao.length === 0) return null;
  const rotulos = midia.moderacao.map((c) => ROTULO_CATEGORIA[c.split('/')[0]!] ?? c);
  return { tom: 'alerta', texto: `conteúdo sensível: ${[...new Set(rotulos)].join(', ')}` };
}
