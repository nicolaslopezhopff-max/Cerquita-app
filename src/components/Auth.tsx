"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { esquecerAparelho, sincronizarPush } from "@/lib/push";

export type Perfil = {
  id: string;
  tipo: "vizinho" | "profissional";
  nome: string;
  foto_url: string | null;
  recinto_id: string | null;
  torre: string | null;
  apto: string | null;
  is_admin: boolean;
};

type Estado = {
  carregando: boolean;
  sessao: Session | null;
  perfil: Perfil | null;
  recarregarPerfil: () => Promise<void>;
  sair: () => Promise<void>;
};

const Ctx = createContext<Estado | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [carregando, setCarregando] = useState(true);
  const [sessao, setSessao] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);

  const buscarPerfil = useCallback(async (s: Session | null) => {
    if (!s) { setPerfil(null); return; }
    const { data } = await supabase().from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    setPerfil((data as Perfil) ?? null);
    if (data) sincronizarPush();
  }, []);

  // Service worker: necessário para as notificações push
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  useEffect(() => {
    const sb = supabase();
    let ativo = true;
    sb.auth.getSession().then(async ({ data }) => {
      if (!ativo) return;
      setSessao(data.session);
      await buscarPerfil(data.session);
      if (ativo) setCarregando(false);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_ev, s) => {
      setSessao(s);
      // Fora do callback para não travar o cliente do Supabase
      setTimeout(() => { buscarPerfil(s); }, 0);
    });
    return () => { ativo = false; sub.subscription.unsubscribe(); };
  }, [buscarPerfil]);

  const valor: Estado = {
    carregando,
    sessao,
    perfil,
    recarregarPerfil: () => buscarPerfil(sessao),
    sair: async () => { await esquecerAparelho(); await supabase().auth.signOut(); setPerfil(null); },
  };
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useAuth(): Estado {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth fora do AuthProvider");
  return v;
}
