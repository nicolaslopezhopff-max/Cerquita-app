"use client";

import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Casca } from "@/components/UI";
import { Busca } from "@/components/vizinho/Busca";
import { Agenda } from "@/components/profissional/Agenda";

export default function Inicio() {
  return (
    <Guarda exige="com-perfil">
      <Conteudo />
    </Guarda>
  );
}

function Conteudo() {
  const { perfil } = useAuth();
  return <Casca>{perfil?.tipo === "profissional" ? <Agenda /> : <Busca />}</Casca>;
}
