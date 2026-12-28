"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/Auth";
import { destino } from "@/components/Guarda";
import { TelaCarregando } from "@/components/TelaCarregando";

export default function Raiz() {
  const { carregando, sessao, perfil } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!carregando) router.replace(destino(sessao, perfil));
  }, [carregando, sessao, perfil, router]);
  return <TelaCarregando />;
}
