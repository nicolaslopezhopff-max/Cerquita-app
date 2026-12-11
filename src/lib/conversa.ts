"use client";

import { supabase } from "@/lib/supabase";

/** Abre (ou cria) a conversa do vizinho com um profissional e devolve o id. */
export async function abrirConversa(vizinhoId: string, profissionalId: string): Promise<string> {
  const sb = supabase();
  const { data: existente } = await sb.from("conversas").select("id")
    .eq("vizinho_id", vizinhoId).eq("profissional_id", profissionalId).maybeSingle();
  if (existente) return existente.id as string;
  const { data, error } = await sb.from("conversas")
    .insert({ vizinho_id: vizinhoId, profissional_id: profissionalId }).select("id").single();
  if (error) throw error;
  return data.id as string;
}
