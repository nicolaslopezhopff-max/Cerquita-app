"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { Guarda } from "@/components/Guarda";
import { Entrada } from "@/components/Entrada";
import css from "@/components/Telas.module.css";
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
      <Entrada>
        <form className={`${css.bloco} ${css.formulario}`} onSubmit={entrar}>
          <h1>Entrar</h1>
          <div>
            <label htmlFor="email">E-mail</label>
            <input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="senha">Senha</label>
            <input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          {aviso && <div className="aviso aviso-ok" role="status">{aviso}</div>}
          <button className={css.botao} disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
          <button type="button" className={`${css.linkVerde} ${css.esqueci}`} onClick={esqueci}>Esqueci minha senha</button>
          {GOOGLE_ATIVO && <div className="ou">ou</div>}
          <BotaoGoogle onErro={setErro} />
        </form>

        <section className={`${css.bloco} ${css.pedir}`}>
          <strong>Ainda não tem conta?</strong>
          <Link href="/cadastro" className={css.botaoContorno}>Criar conta</Link>
        </section>
      </Entrada>
    </Guarda>
  );
}
