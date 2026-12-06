"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Marca } from "@/components/Icones";

export default function NovaSenha() {
  const { carregando, sessao } = useAuth();
  const router = useRouter();
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (senha.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    setEnviando(true);
    const { error } = await supabase().auth.updateUser({ password: senha });
    setEnviando(false);
    if (error) setErro(mensagemErro(error));
    else router.replace("/");
  }

  return (
    <main className="tela tela-centro">
      <Marca />
      {carregando ? <div className="carregando" /> : !sessao ? (
        <div className="cartao pilha">
          <h2>Link expirado</h2>
          <p>Abra de novo o link do e-mail ou peça um novo na tela de entrar.</p>
          <button className="botao" onClick={() => router.replace("/entrar")}>Ir para entrar</button>
        </div>
      ) : (
        <form className="cartao pilha" onSubmit={salvar}>
          <h2>Nova senha</h2>
          {erro && <div className="aviso aviso-erro">{erro}</div>}
          <div className="campo">
            <label htmlFor="senha">Nova senha</label>
            <input id="senha" type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
            <span className="ajuda">Mínimo de 8 caracteres.</span>
          </div>
          <button className="botao" disabled={enviando}>{enviando ? "Salvando…" : "Salvar senha"}</button>
        </form>
      )}
    </main>
  );
}
