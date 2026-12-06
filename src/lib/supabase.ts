"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cliente: SupabaseClient | null = null;

/** Cliente do Supabase para o navegador (sessão guardada no aparelho). */
export function supabase(): SupabaseClient {
  if (!cliente) {
    cliente = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
    );
  }
  return cliente;
}

/** Traduz as mensagens de erro mais comuns do Supabase para português. */
export function mensagemErro(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  const mapa: Record<string, string> = {
    "Invalid login credentials": "E-mail ou senha incorretos.",
    "Email not confirmed": "Confirme seu e-mail antes de entrar. Procure a mensagem na sua caixa de entrada.",
    "User already registered": "Já existe uma conta com este e-mail. Tente entrar.",
    "Password should be at least 6 characters.": "A senha precisa ter pelo menos 6 caracteres.",
    "Unable to validate email address: invalid format": "E-mail inválido.",
  };
  if (mapa[m]) return mapa[m];
  if (m.includes("rate limit")) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  return m;
}
