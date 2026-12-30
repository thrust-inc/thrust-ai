// Os nomes pelos quais o lead cita um produto. A comparação é por regra, contra a lista do catálogo.

/** Só letras e números, sem acento nem caixa: "JOY-LAPA?" e "Joy Lapa" são o mesmo nome. */
export const normalizarNome = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Os produtos que o texto cita, um por produto, com o nome do catálogo que bateu. Vale o nome
 * inteiro. O nome mais longo é lido primeiro e sai do texto: "Joy Lapa" não cita também um "Joy".
 */
export function produtosCitados(
  texto: string,
  produtos: readonly { id: string; nomesAceitos: readonly string[] }[],
): { produtoId: string; nome: string }[] {
  const nomes = new Map<string, { produtoId: string; nome: string }[]>();
  for (const p of produtos) {
    for (const nome of p.nomesAceitos) {
      const chave = normalizarNome(nome);
      if (chave) nomes.set(chave, [...(nomes.get(chave) ?? []), { produtoId: p.id, nome }]);
    }
  }
  const citados = new Map<string, { produtoId: string; nome: string }>();
  let resto = ` ${normalizarNome(texto)} `;
  for (const [chave, donos] of [...nomes].sort(([a], [b]) => b.length - a.length)) {
    if (!resto.includes(` ${chave} `)) continue;
    resto = resto.replaceAll(` ${chave} `, ' | ');
    for (const dono of donos) if (!citados.has(dono.produtoId)) citados.set(dono.produtoId, dono);
  }
  return [...citados.values()];
}
