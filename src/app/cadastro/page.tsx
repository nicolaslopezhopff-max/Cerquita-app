"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { Guarda } from "@/components/Guarda";
import { Entrada } from "@/components/Entrada";
import css from "@/components/Telas.module.css";
import { BotaoGoogle, GOOGLE_ATIVO } from "@/components/BotaoGoogle";

export default function Cadastro() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [erro, setErro] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (senha.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (senha !== senha2) { setErro("As senhas não coincidem."); return; }
    setEnviando(true);
    const { data, error } = await supabase().auth.signUp({
      email: email.trim(),
      password: senha,
      options: { emailRedirectTo: window.location.origin + "/" },
    });
    setEnviando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    // Se a confirmação por e-mail estiver ligada, ainda não há sessão
    if (!data.session) setEnviado(true);
  }

  return (
    <Guarda exige="deslogado">
      <Entrada>
        {enviado ? (
          <section className={`${css.bloco} ${css.formulario}`}>
            <h1>Confirme seu e-mail</h1>
            <p className={css.bio}>Enviamos um link para <strong>{email}</strong>. Toque nele para ativar sua conta e continuar o cadastro.</p>
            <p>Não chegou? Confira a pasta de spam.</p>
            <Link href="/entrar" className={css.botaoContorno}>Voltar para entrar</Link>
          </section>
        ) : (
          <>
            <form className={`${css.bloco} ${css.formulario}`} onSubmit={criar}>
              <h1>Criar conta</h1>
              <p>Primeiro sua conta; depois você escolhe se é morador ou profissional.</p>
              <div>
                <label htmlFor="email">E-mail</label>
                <input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <label htmlFor="senha">Senha</label>
                <input id="senha" type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
                <p className={css.ajuda}>Mínimo de 8 caracteres.</p>
              </div>
              <div>
                <label htmlFor="senha2">Repita a senha</label>
                <input id="senha2" type="password" autoComplete="new-password" required value={senha2} onChange={(e) => setSenha2(e.target.value)} />
              </div>
              {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
              <button className={css.botao} disabled={enviando}>{enviando ? "Criando…" : "Criar conta"}</button>
              {GOOGLE_ATIVO && <div className="ou">ou</div>}
              <BotaoGoogle onErro={setErro} />
            </form>

            <section className={`${css.bloco} ${css.pedir}`}>
              <strong>Já tem conta?</strong>
              <Link href="/entrar" className={css.botaoContorno}>Entrar</Link>
            </section>
          </>
        )}
      </Entrada>
    </Guarda>
  );
}
