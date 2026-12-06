"use client";

import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Marca } from "@/components/Icones";

// Tela provisória: aqui entram a busca (morador) e a agenda (profissional) nas próximas etapas.
export default function Inicio() {
  return (
    <Guarda exige="com-perfil">
      <Conteudo />
    </Guarda>
  );
}

function Conteudo() {
  const { perfil, sair } = useAuth();
  if (!perfil) return null;
  const primeiro = perfil.nome.split(" ")[0];
  return (
    <main className="tela">
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <div style={{ flex: "none" }}><Marca /></div>
        <button className="botao botao-texto" style={{ flex: "none" }} onClick={sair}>Sair</button>
      </div>
      <h1>Olá, {primeiro}!</h1>
      <div className="cartao pilha">
        {perfil.tipo === "vizinho" ? (
          <>
            <h2>Sua conta de morador está pronta</h2>
            <p className="suave">Torre {perfil.torre} · Apto {perfil.apto}</p>
            <p>Em breve, aqui você vai encontrar os profissionais do seu condomínio.</p>
          </>
        ) : (
          <>
            <h2>Seu perfil profissional foi criado</h2>
            <p>Em breve, aqui você vai montar seus serviços, horários e agenda.</p>
          </>
        )}
      </div>
    </main>
  );
}
