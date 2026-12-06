"use client";

import { useState } from "react";
import { supabase, mensagemErro } from "@/lib/supabase";
import { IconeGoogle } from "@/components/Icones";

/** Só aparece quando o login com Google estiver configurado no Supabase. */
export const GOOGLE_ATIVO = process.env.NEXT_PUBLIC_GOOGLE_ATIVO === "1";

export function BotaoGoogle({ onErro }: { onErro: (m: string) => void }) {
  const [enviando, setEnviando] = useState(false);
  if (!GOOGLE_ATIVO) return null;
  return (
    <button
      type="button"
      className="botao botao-secundario"
      disabled={enviando}
      onClick={async () => {
        setEnviando(true);
        const { error } = await supabase().auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: window.location.origin + "/" },
        });
        if (error) { onErro(mensagemErro(error)); setEnviando(false); }
      }}
    >
      <IconeGoogle /> Continuar com Google
    </button>
  );
}
