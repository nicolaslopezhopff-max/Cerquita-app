"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { enviarFoto } from "@/lib/imagem";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Casca, I } from "@/components/UI";
import { estilo } from "@/components/Categorias";
import { IconeVoltar } from "@/components/Icones";
import css from "@/components/Telas.module.css";
import type { Categoria } from "@/lib/tipos";

export default function NovoOrcamento() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { perfil } = useAuth();
  const router = useRouter();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [categoria, setCategoria] = useState<number | null>(null);
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [quando, setQuando] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (perfil?.tipo === "profissional") { router.replace("/orcamentos"); return; }
    const slug = new URLSearchParams(window.location.search).get("categoria");
    supabase().from("categorias").select("*").order("ordem").then(({ data }) => {
      const lista = (data as Categoria[]) ?? [];
      setCategorias(lista);
      const c = lista.find((x) => x.slug === slug);
      if (c) setCategoria(c.id);
    });
  }, [perfil?.tipo, router]);

  async function enviar() {
    if (!perfil || !categoria || titulo.trim().length < 3) return;
    setErro(""); setEnviando(true);
    try {
      const foto_url = foto ? await enviarFoto(foto, "orcamento") : null;
      const { data, error } = await supabase().from("pedidos").insert({
        vizinho_id: perfil.id, recinto_id: perfil.recinto_id, categoria_id: categoria,
        titulo: titulo.trim(), descricao: descricao.trim() || null, quando: quando.trim() || null, foto_url,
      }).select("id").single();
      if (error) throw error;
      router.replace(`/orcamentos/${data.id}?novo=1`);
    } catch (e) {
      setErro(mensagemErro(e));
      setEnviando(false);
    }
  }

  return (
    <Casca semNav>
      <div className={`${css.tela} ${css.comRodape}`}>
        <div className={css.barraPerfil}>
          <button aria-label="Voltar" onClick={() => router.back()}><IconeVoltar tamanho={26} /></button>
          <h1>Pedir orçamento</h1>
        </div>

        <section className={css.bloco}>
          <p className={css.informe}>Conte o que você precisa. Os profissionais que atendem o seu condomínio recebem o pedido e mandam propostas com preço. Você compara e escolhe, sem compromisso.</p>
        </section>

        <section className={css.bloco}>
          <div className={css.titulo}><h2>Tipo de serviço</h2></div>
          <div className={css.categorias}>
            {categorias.map((c) => (
              <button key={c.id} aria-pressed={categoria === c.id} onClick={() => setCategoria(c.id)}>{estilo(c.slug).icone}{c.nome}</button>
            ))}
          </div>
        </section>

        <section className={`${css.bloco} ${css.formulario}`}>
          <h2>Seu pedido</h2>
          <div>
            <label htmlFor="titulo">O que você precisa?</label>
            <input id="titulo" maxLength={120} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Instalar chuveiro elétrico" />
          </div>
          <div>
            <label htmlFor="descricao">Detalhes (opcional)</label>
            <textarea id="descricao" rows={4} maxLength={2000} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Medidas, quantidade, sabor, marca, o que já tem em casa…" />
          </div>
          <div>
            <label htmlFor="quando">Para quando? (opcional)</label>
            <input id="quando" maxLength={120} value={quando} onChange={(e) => setQuando(e.target.value)} placeholder="Ex.: sábado de manhã" />
          </div>
          <div>
            <span className={css.rotulo}>Foto (opcional)</span>
            <button className={`${css.botaoContorno} ${css.arquivo}`} onClick={() => entrada.current?.click()}>{I.mais}<span>{foto ? foto.name : "Adicionar uma foto"}</span></button>
            <input ref={entrada} type="file" accept="image/*" hidden style={{ display: "none" }} onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
            <p className={css.ajuda}>Uma foto ajuda o profissional a dar um preço certo.</p>
          </div>
        </section>

        <p className={css.informe}>
          O pedido mostra só a sua torre (não o apartamento) e fica aberto por 7 dias. Ao aceitar uma proposta, abrimos uma conversa para vocês combinarem os detalhes.
        </p>

        <div className={css.rodape}>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <button className={css.botao} disabled={!categoria || titulo.trim().length < 3 || enviando} onClick={enviar}>
            {enviando ? "Enviando…" : !categoria ? "Escolha o tipo de serviço" : titulo.trim().length < 3 ? "Diga o que você precisa" : "Enviar pedido"}
          </button>
        </div>
      </div>
    </Casca>
  );
}
