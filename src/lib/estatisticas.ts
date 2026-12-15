"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Estatistica } from "@/lib/tipos";

/** Números públicos (atendimentos, vizinhos que contrataram, tempo de resposta, destaque) de vários profissionais */
export function useEstatisticas(ids: string[]): Record<string, Estatistica> {
  const chave = [...new Set(ids)].sort().join(",");
  const [mapa, setMapa] = useState<Record<string, Estatistica>>({});
  useEffect(() => {
    if (!chave) return;
    supabase().rpc("estatisticas_profissionais", { p_ids: chave.split(",") }).then(({ data }) => {
      setMapa(Object.fromEntries(((data as Estatistica[]) ?? []).map((e) => [e.profissional_id, e])));
    });
  }, [chave]);
  return mapa;
}

/** "Responde em minutos" / "Responde em ~2 h"; quem demora mais de um dia não ganha o selo */
export function tempoResposta(min: number | null | undefined): string | null {
  if (min == null) return null;
  if (min <= 15) return "Responde em minutos";
  if (min < 60) return `Responde em ~${Math.max(5, Math.round(min / 5) * 5)} min`;
  if (min < 24 * 60) return `Responde em ~${Math.round(min / 60)} h`;
  return null;
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
