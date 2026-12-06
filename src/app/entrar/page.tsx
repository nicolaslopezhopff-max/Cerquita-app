"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { Guarda } from "@/components/Guarda";
import { Marca } from "@/components/Icones";
import { BotaoGoogle, GOOGLE_ATIVO } from "@/components/BotaoGoogle";

export default function Entrar() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(""); setAviso(""); setEnviando(true);
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) setErro(mensagemErro(error));
    setEnviando(false);
  }

  async function esqueci() {
    setErro(""); setAviso("");
    if (!email.trim()) { setErro("Escreva seu e-mail acima e toque de novo em “Esqueci minha senha”."); return; }
    const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin + "/nova-senha",
    });
    if (error) setErro(mensagemErro(error));
    else setAviso("Enviamos um link para criar uma nova senha. Confira seu e-mail.");
  }

  return (
    <Guarda exige="deslogado">
      <main className="tela tela-centro">
        <div className="pilha" style={{ gap: 8 }}>
          <Marca />
          <p className="suave">Profissionais de confiança que vão até a sua casa.</p>
        </div>

        <form className="cartao pilha" onSubmit={entrar}>
          <h2>Entrar</h2>
          {erro && <div className="aviso aviso-erro">{erro}</div>}
          {aviso && <div className="aviso aviso-ok">{aviso}</div>}
          <div className="campo">
            <label htmlFor="email">E-mail</label>
            <input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="senha">Senha</label>
            <input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </div>
          <button className="botao" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
          <button type="button" className="botao botao-texto" onClick={esqueci} style={{ alignSelf: "center" }}>
            Esqueci minha senha
          </button>
          {GOOGLE_ATIVO && <div className="ou">ou</div>}
          <BotaoGoogle onErro={setErro} />
        </form>

        <p className="centro">Ainda não tem conta? <Link href="/cadastro">Criar conta</Link></p>
      </main>
    </Guarda>
  );
}
