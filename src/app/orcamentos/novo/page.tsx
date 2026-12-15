"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { enviarFoto } from "@/lib/imagem";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Casca, I, Topo } from "@/components/UI";
import { BlocoCategoria } from "@/components/Categorias";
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

  const nomeCategoria = categorias.find((c) => c.id === categoria)?.nome;
  return (
    <Casca semNav>
      <Topo titulo="Pedir orçamento" voltar />
      <p className="suave">Conte o que você precisa. Os profissionais que atendem o seu condomínio recebem o pedido e mandam propostas com preço. Você compara e escolhe, sem compromisso.</p>

      <div className="secao">
        <span className="secao-titulo">Tipo de serviço</span>
        <div className="rolagem-h">
          {categorias.map((c) => <BlocoCategoria key={c.id} slug={c.slug} nome={c.nome} ativo={categoria === c.id} onClick={() => setCategoria(c.id)} />)}
        </div>
      </div>
      <div className="campo">
        <label htmlFor="titulo">O que você precisa?</label>
        <input id="titulo" maxLength={120} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Instalar chuveiro elétrico, bolo para 40 pessoas" />
      </div>
      <div className="campo">
        <label htmlFor="descricao">Detalhes (opcional)</label>
        <textarea id="descricao" rows={4} maxLength={2000} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Medidas, quantidade, sabor, marca, o que já tem em casa…" />
      </div>
      <div className="campo">
        <label htmlFor="quando">Para quando? (opcional)</label>
        <input id="quando" maxLength={120} value={quando} onChange={(e) => setQuando(e.target.value)} placeholder="Ex.: sábado de manhã, o quanto antes" />
      </div>
      <div className="campo">
        <label>Foto (opcional)</label>
        <button className="botao botao-secundario" onClick={() => entrada.current?.click()}>{I.mais} {foto ? foto.name : "Adicionar uma foto"}</button>
        <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
        <span className="ajuda">Uma foto ajuda o profissional a dar um preço certo.</span>
      </div>
      <div className="aviso aviso-info">
        O pedido mostra só a sua torre (não o apartamento) e fica aberto por 7 dias. Ao aceitar uma proposta, abrimos uma conversa para vocês combinarem os detalhes.
      </div>
      {erro && <div className="aviso aviso-erro">{erro}</div>}
      <button className="botao" disabled={!categoria || titulo.trim().length < 3 || enviando} onClick={enviar}>
        {enviando ? "Enviando…" : nomeCategoria ? `Enviar para os profissionais de ${nomeCategoria}` : "Escolha o tipo de serviço"}
      </button>
    </Casca>
  );
}
