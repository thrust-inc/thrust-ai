// Horários de visita (A7): janelas do produto, em hora local, menos os bloqueios, com antecedência
// mínima e horizonte. Todo instante é absoluto (UTC); o fuso do produto só converte a hora local.
// O Brasil não tem horário de verão desde 2019, mas a conversão não presume isso.

export const ANTECEDENCIA_VISITA_MS = 2 * 3600_000;
export const HORIZONTE_VISITA_DIAS = 14;
const DIA_MS = 24 * 3600_000;

export interface JanelaLocal {
  /** 0 = domingo. */
  diaSemana: number;
  /** HH:MM, hora local do produto. */
  horaInicio: string;
  horaFim: string;
  duracaoSlotMin: number;
}

export interface Bloqueio {
  inicio: Date;
  fim: Date;
}

const DIAS_SEMANA = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

const formatadores = new Map<string, Intl.DateTimeFormat>();
function partesNoFuso(d: Date, fuso: string) {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: fuso,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    formatadores.set(fuso, f);
  }
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    ano: Number(p.year),
    mes: Number(p.month),
    dia: Number(p.day),
    hora: Number(p.hour),
    minuto: Number(p.minute),
    segundo: Number(p.second),
    diaSemana: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday!),
  };
}

/** Diferença entre a hora local do fuso e UTC, em ms, no instante dado. */
function deslocamento(d: Date, fuso: string): number {
  const p = partesNoFuso(d, fuso);
  return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - Math.floor(d.getTime() / 1000) * 1000;
}

/** Instante de uma data e hora locais no fuso. */
export function instanteLocal(ano: number, mes: number, dia: number, minutosDoDia: number, fuso: string): Date {
  const comoUtc = Date.UTC(ano, mes - 1, dia, 0, minutosDoDia);
  let t = comoUtc - deslocamento(new Date(comoUtc), fuso);
  t = comoUtc - deslocamento(new Date(t), fuso); // segunda passada acerta a virada de horário, se houver
  return new Date(t);
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** Data e hora no fuso do produto, em ISO 8601 com o deslocamento, e o dia da semana. */
export function formatarNoFuso(d: Date, fuso: string): { iso: string; data: string; hora: string; diaSemana: string } {
  const p = partesNoFuso(d, fuso);
  const desl = Math.round(deslocamento(d, fuso) / 60_000);
  const sinal = desl < 0 ? '-' : '+';
  const abs = Math.abs(desl);
  const data = `${p.ano}-${doisDigitos(p.mes)}-${doisDigitos(p.dia)}`;
  const hora = `${doisDigitos(p.hora)}:${doisDigitos(p.minuto)}`;
  return {
    iso: `${data}T${hora}:${doisDigitos(p.segundo)}${sinal}${doisDigitos(Math.floor(abs / 60))}:${doisDigitos(abs % 60)}`,
    data,
    hora,
    diaSemana: DIAS_SEMANA[p.diaSemana]!,
  };
}

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

/** Horários livres, em ordem: dentro das janelas, fora dos bloqueios, de agora + 2 h até agora + 14 dias. */
export function calcularHorarios(p: {
  janelas: JanelaLocal[];
  bloqueios: Bloqueio[];
  fuso: string;
  agora: Date;
}): Date[] {
  const inicioMin = p.agora.getTime() + ANTECEDENCIA_VISITA_MS;
  const fimMax = p.agora.getTime() + HORIZONTE_VISITA_DIAS * DIA_MS;
  const hoje = partesNoFuso(p.agora, p.fuso);
  const horarios: Date[] = [];
  for (let i = 0; i <= HORIZONTE_VISITA_DIAS; i++) {
    // Meio-dia evita cair no dia errado perto da meia-noite.
    const ref = new Date(Date.UTC(hoje.ano, hoje.mes - 1, hoje.dia + i, 12));
    const ano = ref.getUTCFullYear();
    const mes = ref.getUTCMonth() + 1;
    const dia = ref.getUTCDate();
    const diaSemana = ref.getUTCDay();
    for (const j of p.janelas.filter((x) => x.diaSemana === diaSemana)) {
      const fimJanela = minutos(j.horaFim);
      for (let m = minutos(j.horaInicio); m + j.duracaoSlotMin <= fimJanela; m += j.duracaoSlotMin) {
        const inicio = instanteLocal(ano, mes, dia, m, p.fuso);
        const t = inicio.getTime();
        if (t < inicioMin || t > fimMax) continue;
        const fim = t + j.duracaoSlotMin * 60_000;
        if (p.bloqueios.some((b) => b.inicio.getTime() < fim && b.fim.getTime() > t)) continue;
        horarios.push(inicio);
      }
    }
  }
  return [...new Map(horarios.map((h) => [h.getTime(), h])).values()].sort((a, b) => a.getTime() - b.getTime());
}
