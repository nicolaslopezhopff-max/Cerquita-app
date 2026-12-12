"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Avatar, Carregando, Estrelas, Vazio } from "@/components/UI";
import { Marca } from "@/components/Icones";
import { dinheiro } from "@/lib/formatos";
import type { Categoria, ProfissionalLista } from "@/lib/tipos";
import { pontuar } from "@/lib/busca";
import { BlocoCategoria, EtiquetaCategoria } from "@/components/Categorias";

export function Busca() {
  const { perfil } = useAuth();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [profs, setProfs] = useState<ProfissionalLista[] | null>(null);
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<number | "fav" | null>(null);

  useEffect(() => {
    if (!perfil?.recinto_id) return;
    const sb = supabase();
    sb.from("categorias").select("*").order("ordem").then(({ data }) => setCategorias((data as Categoria[]) ?? []));
    sb.from("favoritos").select("profissional_id").then(({ data }) => setFavoritos((data ?? []).map((f) => f.profissional_id as string)));
    sb.from("profissionais")
      .select("id, bio, nota_media, n_avaliacoes, categoria_id, deslocamento_min, perfil:profiles!profissionais_id_fkey(nome, foto_url), servicos(nome, descricao, preco, ativo), produtos_encomenda(nome, descricao, preco_base, ativo), profissional_recintos!inner(recinto_id)")
      .eq("profissional_recintos.recinto_id", perfil.recinto_id)
      .order("nota_media", { ascending: false })
      .then(({ data }) => setProfs((data as unknown as ProfissionalLista[]) ?? []));
  }, [perfil?.recinto_id]);

  const nomeCategoria = useMemo(() => Object.fromEntries(categorias.map((c) => [c.id, c.nome])), [categorias]);
  const slugCategoria = useMemo(() => Object.fromEntries(categorias.map((c) => [c.id, c.slug])), [categorias]);

  // Busca por sinônimos e sem acentos; os mais relevantes primeiro
  const visiveis = (profs ?? [])
    .filter((p) => !(filtro === "fav" && !favoritos.includes(p.id)) && !(typeof filtro === "number" && p.categoria_id !== filtro))
    .map((p) => ({
      p,
      pontos: pontuar(texto, {
        categoriaSlug: slugCategoria[p.categoria_id ?? 0],
        textos: [p.perfil.nome, nomeCategoria[p.categoria_id ?? 0], p.bio,
          ...p.servicos.filter((s) => s.ativo).flatMap((s) => [s.nome, s.descricao]),
          ...p.produtos_encomenda.filter((s) => s.ativo).flatMap((s) => [s.nome, s.descricao])],
      }),
    }))
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .map((x) => x.p);

  const precoMinimo = (p: ProfissionalLista) => {
    const precos = [
      ...p.servicos.filter((s) => s.ativo).map((s) => Number(s.preco)),
      ...p.produtos_encomenda.filter((s) => s.ativo).map((s) => Number(s.preco_base)),
    ];
    return precos.length ? Math.min(...precos) : null;
  };

  return (
    <>
      <div className="hero">
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <div style={{ flex: "none" }}><Marca clara /></div>
        </div>
        <div>
          <h1>Olá, {perfil?.nome.split(" ")[0]}!</h1>
          <p>Do que você precisa hoje?</p>
        </div>
        <input type="search" placeholder="Ex.: corte de cabelo, manicure, bolo…" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>

      <div className="rolagem-h" style={{ paddingTop: 2 }}>
        {categorias.map((c) => (
          <BlocoCategoria key={c.id} slug={c.slug} nome={c.nome} ativo={filtro === c.id} onClick={() => setFiltro(filtro === c.id ? null : c.id)} />
        ))}
      </div>
      <div className="linha" style={{ justifyContent: "flex-start", gap: 8 }}>
        <button className={"chip" + (filtro === null ? " ativo" : "")} style={{ flex: "none" }} onClick={() => setFiltro(null)}>Todos</button>
        <button className={"chip" + (filtro === "fav" ? " ativo" : "")} style={{ flex: "none" }} onClick={() => setFiltro("fav")}>♥ Favoritos</button>
      </div>

      {profs === null ? <Carregando /> : visiveis.length === 0 ? (
        <Vazio
          titulo={filtro === "fav" ? "Você ainda não tem favoritos" : "Nenhum profissional encontrado"}
          texto={filtro === "fav" ? "Toque no coração no perfil de um profissional para guardá-lo aqui." : "Tente outra categoria ou outra palavra."}
        />
      ) : (
        <div className="lista">
          {visiveis.map((p) => {
            const preco = precoMinimo(p);
            return (
              <Link key={p.id} href={`/p/${p.id}`} className="item">
                <Avatar nome={p.perfil.nome} foto={p.perfil.foto_url} tamanho={56} />
                <div className="item-corpo">
                  <span className="item-titulo cortar">{p.perfil.nome} {favoritos.includes(p.id) && <span style={{ color: "var(--terracota)" }}>♥</span>}</span>
                  <span><EtiquetaCategoria slug={slugCategoria[p.categoria_id ?? 0]} nome={nomeCategoria[p.categoria_id ?? 0]} /></span>
                  <Estrelas nota={p.nota_media} total={p.n_avaliacoes} />
                </div>
                {preco !== null && <div className="centro"><span className="suave" style={{ fontSize: 12 }}>a partir de</span><br /><span className="preco">{dinheiro(preco)}</span></div>}
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
