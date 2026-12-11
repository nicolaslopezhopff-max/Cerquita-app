"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/Auth";

type Exige = "deslogado" | "sem-perfil" | "com-perfil";

/** Decide para onde o usuário vai, conforme a sessão e o perfil. */
export function destino(sessao: unknown, perfil: { is_admin?: boolean } | null): string {
  if (!sessao) return "/entrar";
  if (!perfil) return "/completar-perfil";
  return perfil.is_admin ? "/admin" : "/inicio";
}

/** Mostra a tela só no estado certo; caso contrário, redireciona. */
export function Guarda({ exige, children }: { exige: Exige; children: React.ReactNode }) {
  const { carregando, sessao, perfil } = useAuth();
  const router = useRouter();
  const estado: Exige = !sessao ? "deslogado" : !perfil ? "sem-perfil" : "com-perfil";
  const ok = !carregando && estado === exige;

  useEffect(() => {
    if (!carregando && estado !== exige) router.replace(destino(sessao, perfil));
  }, [carregando, estado, exige, router, sessao, perfil]);

  if (!ok) return <div className="tela tela-centro"><div className="carregando" /></div>;
  return <>{children}</>;
}
