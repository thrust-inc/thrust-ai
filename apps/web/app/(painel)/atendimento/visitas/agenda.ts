import { tituloDoDia } from '../../../../lib/dia.ts';

/** As visitas, já em ordem de data, em grupos por dia. */
export function agruparPorDia<T extends { dataHora: Date; fusoHorario: string }>(visitas: T[], agora: Date) {
  const grupos: { titulo: string; visitas: T[] }[] = [];
  for (const v of visitas) {
    const titulo = tituloDoDia(v.dataHora, agora, v.fusoHorario);
    const grupo = grupos.find((g) => g.titulo === titulo);
    if (grupo) grupo.visitas.push(v);
    else grupos.push({ titulo, visitas: [v] });
  }
  return grupos;
}
