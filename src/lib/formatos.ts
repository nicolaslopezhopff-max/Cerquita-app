// Datas e valores, sempre no horário de São Paulo (Brasil não tem horário de verão desde 2019).
export const FUSO = "America/Sao_Paulo";
export const OFFSET = "-03:00";

export const dinheiro = (v: number | null | undefined) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** R$ 40 em vez de R$ 40,00 */
export const precoCurto = (v: number | null | undefined) => dinheiro(v).replace(/,00$/, "");

/** "2026-12-11" no fuso de SP */
export function dataSP(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(d);
}

/** Dia da semana (0 = domingo) de uma data "AAAA-MM-DD" */
export const diaSemana = (data: string) => new Date(`${data}T12:00:00${OFFSET}`).getUTCDay();

export function somarDias(data: string, n: number): string {
  const d = new Date(`${data}T12:00:00${OFFSET}`);
  d.setUTCDate(d.getUTCDate() + n);
  return dataSP(d);
}

export const instante = (data: string, hora: string) => new Date(`${data}T${hora.slice(0, 5)}:00${OFFSET}`);

export const hora = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });

export const diaCurto = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "short", day: "2-digit", month: "short" });

export const diaLongo = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO, weekday: "long", day: "numeric", month: "long" });

export const dataCurta = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" });

/** "hoje", "amanhã" ou a data */
export function quando(iso: string): string {
  const d = dataSP(new Date(iso));
  const hoje = dataSP();
  if (d === hoje) return "Hoje";
  if (d === somarDias(hoje, 1)) return "Amanhã";
  return diaCurto(iso);
}

/** Para o quadradinho da data: "hoje", o dia da semana se estiver perto, ou o mês */
export function etiquetaDia(iso: string): { rotulo: string; numero: string } {
  const dia = dataSP(new Date(iso));
  const hoje = dataSP();
  const perto = dia > hoje && dia <= somarDias(hoje, 6);
  const parte = (o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO, ...o }).replace(".", "");
  return { rotulo: dia === hoje ? "hoje" : parte(perto ? { weekday: "short" } : { month: "short" }), numero: parte({ day: "numeric" }) };
}

export const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export function duracao(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, "0") : ""}` : `${m} min`;
}

export const iniciais = (nome?: string | null) =>
  (nome ?? "?").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
