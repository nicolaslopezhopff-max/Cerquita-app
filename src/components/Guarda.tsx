"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/Auth";
import { TelaCarregando } from "@/components/TelaCarregando";

type Exige = "deslogado" | "sem-perfil" | "com-perfil";

/** Decide para onde o usuário vai, conforme a sessão e o perfil. */
export function destino(sessao: unknown, perfil: { is_admin?: boolean } | null): string {
  if (!sessao) return "/entrar";
  if (!perfil) return "/completar-perfil";
  // Volta para a página que a pessoa abriu antes de entrar (ex.: o cartão de um profissional)
  try {
    const volta = localStorage.getItem("cerquita_volta");
    if (volta) {
      // Apaga um pouco depois (o React pode chamar duas vezes seguidas)
      setTimeout(() => localStorage.removeItem("cerquita_volta"), 1500);
      if (volta.startsWith("/") && !volta.startsWith("//")) return volta;
    }
  } catch { /* sem armazenamento local */ }
  return perfil.is_admin ? "/admin" : "/inicio";
}

/** Guarda a página para onde voltar depois do login */
export function lembrarVolta(caminho: string) {
  try { if (caminho.startsWith("/") && !caminho.startsWith("//")) localStorage.setItem("cerquita_volta", caminho); } catch { /* ignora */ }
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

  if (!ok) return <TelaCarregando />;
  return <>{children}</>;
}
