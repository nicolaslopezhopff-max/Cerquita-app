"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Entrada } from "@/components/Entrada";
import css from "@/components/Telas.module.css";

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
    <Entrada>
      {carregando ? <div className="carregando" /> : !sessao ? (
        <section className={`${css.bloco} ${css.formulario}`}>
          <h1>Link expirado</h1>
          <p>Abra de novo o link do e-mail ou peça um novo na tela de entrar.</p>
          <button className={css.botao} onClick={() => router.replace("/entrar")}>Ir para entrar</button>
        </section>
      ) : (
        <form className={`${css.bloco} ${css.formulario}`} onSubmit={salvar}>
          <h1>Criar nova senha</h1>
          <div>
            <label htmlFor="senha">Nova senha</label>
            <input id="senha" type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
            <p className={css.ajuda}>Mínimo de 8 caracteres.</p>
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <button className={css.botao} disabled={enviando}>{enviando ? "Salvando…" : "Salvar senha"}</button>
        </form>
      )}
    </Entrada>
  );
}
