"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { Guarda } from "@/components/Guarda";
import { Marca } from "@/components/Icones";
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
      <main className="tela tela-centro">
        <Marca />
        {enviado ? (
          <div className="cartao pilha">
            <h2>Confirme seu e-mail</h2>
            <p>Enviamos um link para <strong>{email}</strong>. Toque nele para ativar sua conta e continuar o cadastro.</p>
            <p className="suave">Não chegou? Confira a pasta de spam.</p>
            <Link href="/entrar" className="botao botao-secundario">Voltar para entrar</Link>
          </div>
        ) : (
          <form className="cartao pilha" onSubmit={criar}>
            <h2>Criar conta</h2>
            <p className="suave">Primeiro sua conta; depois você escolhe se é vizinho ou profissional.</p>
            {erro && <div className="aviso aviso-erro">{erro}</div>}
            <div className="campo">
              <label htmlFor="email">E-mail</label>
              <input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="senha">Senha</label>
              <input id="senha" type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
              <span className="ajuda">Mínimo de 8 caracteres.</span>
            </div>
            <div className="campo">
              <label htmlFor="senha2">Repita a senha</label>
              <input id="senha2" type="password" autoComplete="new-password" required value={senha2} onChange={(e) => setSenha2(e.target.value)} />
            </div>
            <button className="botao" disabled={enviando}>{enviando ? "Criando…" : "Criar conta"}</button>
            {GOOGLE_ATIVO && <div className="ou">ou</div>}
            <BotaoGoogle onErro={setErro} />
          </form>
        )}
        <p className="centro">Já tem conta? <Link href="/entrar">Entrar</Link></p>
      </main>
    </Guarda>
  );
}
