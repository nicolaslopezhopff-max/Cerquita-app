import { diaSemana, instante } from "@/lib/formatos";
import type { Disponibilidade } from "@/lib/tipos";

export type Ocupado = { inicio: string; fim: string; recinto_id: string | null };

const PASSO_MIN = 30;

/**
 * Horários livres num dia para um serviço de `duracaoMin` minutos.
 * - respeita a disponibilidade semanal do profissional;
 * - não colide com reservas nem bloqueios;
 * - se a reserva vizinha é em outro condomínio, deixa o tempo de deslocamento.
 */
export function horariosLivres(opts: {
  data: string;
  duracaoMin: number;
  disponibilidade: Disponibilidade[];
  ocupados: Ocupado[];
  recintoId: string | null;
  deslocamentoMin: number;
  antecedenciaMin?: number;
  agora?: Date;
}): Date[] {
  const { data, duracaoMin, disponibilidade, ocupados, recintoId, deslocamentoMin } = opts;
  const agora = opts.agora ?? new Date();
  const limite = agora.getTime() + (opts.antecedenciaMin ?? 60) * 60_000;
  const dur = duracaoMin * 60_000;
  const desl = deslocamentoMin * 60_000;
  const dia = diaSemana(data);
  const blocos = ocupados.map((o) => {
    const outroLugar = o.recinto_id !== null && recintoId !== null && o.recinto_id !== recintoId;
    return { ini: new Date(o.inicio).getTime() - (outroLugar ? desl : 0), fim: new Date(o.fim).getTime() + (outroLugar ? desl : 0) };
  });
  const livres: number[] = [];
  for (const d of disponibilidade.filter((x) => x.dia_semana === dia)) {
    const abre = instante(data, d.hora_inicio).getTime();
    const fecha = instante(data, d.hora_fim).getTime();
    for (let t = abre; t + dur <= fecha; t += PASSO_MIN * 60_000) {
      if (t < limite) continue;
      if (blocos.some((b) => t < b.fim && t + dur > b.ini)) continue;
      livres.push(t);
    }
  }
  return [...new Set(livres)].sort((a, b) => a - b).map((t) => new Date(t));
}
