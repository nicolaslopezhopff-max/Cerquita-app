"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Avatar, Carregando, Estrelas, Vazio } from "@/components/UI";
import { Marca } from "@/components/Icones";
import { AtivarAvisos, Sino } from "@/components/Avisos";
import { ProvaSocial } from "@/components/Selos";
import { dataSP, dinheiro } from "@/lib/formatos";
import type { Categoria, ProfissionalLista } from "@/lib/tipos";
import { pontuar } from "@/lib/busca";
import { useEstatisticas } from "@/lib/estatisticas";
import { BlocoCategoria, EtiquetaCategoria } from "@/components/Categorias";

type Passada = {
  id: string; servico_id: string; profissional_id: string; inicio: string; status: string;
  servico: { nome: string; retorno_dias: number | null; ativo: boolean } | null;
  prof: { perfil: { nome: string; foto_url: string | null } } | null;
};
type Retorno = { servicoId: string; servico: string; prof: string; foto: string | null; dias: number };

export function Busca() {
  const { perfil } = useAuth();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [profs, setProfs] = useState<ProfissionalLista[] | null>(null);
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [passadas, setPassadas] = useState<Passada[]>([]);
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<number | "fav" | null>(null);

  useEffect(() => {
    if (!perfil?.recinto_id) return;
    const sb = supabase();
    sb.from("categorias").select("*").order("ordem").then(({ data }) => setCategorias((data as Categoria[]) ?? []));
    sb.from("favoritos").select("profissional_id").then(({ data }) => setFavoritos((data ?? []).map((f) => f.profissional_id as string)));
    sb.from("profissionais")
      .select("id, bio, nota_media, n_avaliacoes, categoria_id, deslocamento_min, confirmacao_automatica, perfil:profiles!profissionais_id_fkey(nome, foto_url), servicos(nome, descricao, preco, ativo), produtos_encomenda(nome, descricao, preco_base, ativo), profissional_recintos!inner(recinto_id)")
      .eq("profissional_recintos.recinto_id", perfil.recinto_id)
      .order("nota_media", { ascending: false })
      .then(({ data }) => setProfs((data as unknown as ProfissionalLista[]) ?? []));
    // Para o "hora de repetir": últimos atendimentos e reservas futuras
    sb.from("reservas")
      .select("id, servico_id, profissional_id, inicio, status, servico:servicos(nome, retorno_dias, ativo), prof:profissionais(perfil:profiles!profissionais_id_fkey(nome, foto_url))")
      .eq("vizinho_id", perfil.id).in("status", ["concluida", "pendente", "confirmada"])
      .order("inicio", { ascending: false }).limit(60)
      .then(({ data }) => setPassadas((data as unknown as Passada[]) ?? []));
  }, [perfil?.recinto_id, perfil?.id]);

  const est = useEstatisticas((profs ?? []).map((p) => p.id));
  const nomeCategoria = useMemo(() => Object.fromEntries(categorias.map((c) => [c.id, c.nome])), [categorias]);
  const slugCategoria = useMemo(() => Object.fromEntries(categorias.map((c) => [c.id, c.slug])), [categorias]);

  // Serviços que costumam se repetir (o profissional define a cada quantos dias)
  const retornos = useMemo<Retorno[]>(() => {
    const hoje = new Date(`${dataSP()}T12:00:00-03:00`).getTime();
    const vistos = new Set<string>();
    const r: Retorno[] = [];
    for (const p of passadas) {
      if (p.status !== "concluida" || !p.servico?.retorno_dias || !p.servico.ativo || vistos.has(p.servico_id)) continue;
      vistos.add(p.servico_id);
      const marcadaDepois = passadas.some((o) => o.profissional_id === p.profissional_id && o.status !== "concluida" && o.inicio > p.inicio);
      const dias = Math.floor((hoje - new Date(p.inicio).getTime()) / 86400_000);
      if (!marcadaDepois && dias >= p.servico.retorno_dias - 2 && dias <= 180) {
        r.push({ servicoId: p.servico_id, servico: p.servico.nome, prof: p.prof?.perfil.nome ?? "", foto: p.prof?.perfil.foto_url ?? null, dias });
      }
    }
    return r.slice(0, 2);
  }, [passadas]);

  // Relevância: palavras buscadas primeiro; depois destaque, vizinhos que contrataram e nota
  const relevancia = (p: ProfissionalLista) => {
    const e = est[p.id];
    return (e?.destaque ? 100 : 0) + Math.min(e?.vizinhos_do_condominio ?? 0, 10) * 5
      + Number(p.nota_media) * 2 + Math.min(p.n_avaliacoes, 20) * 0.5;
  };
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
    .sort((a, b) => b.pontos - a.pontos || relevancia(b.p) - relevancia(a.p))
    .map((x) => x.p);

  const precoMinimo = (p: ProfissionalLista) => {
    const precos = [
      ...p.servicos.filter((s) => s.ativo).map((s) => Number(s.preco)),
      ...p.produtos_encomenda.filter((s) => s.ativo).map((s) => Number(s.preco_base)),
    ];
    return precos.length ? Math.min(...precos) : null;
  };
  const slugFiltro = typeof filtro === "number" ? slugCategoria[filtro] : undefined;
  const linkOrcamento = `/orcamentos/novo${slugFiltro ? `?categoria=${slugFiltro}` : ""}`;

  return (
    <>
      <div className="hero">
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <div style={{ flex: "none" }}><Marca clara /></div>
          <Sino claro />
        </div>
        <div>
          <h1>Olá, {perfil?.nome.split(" ")[0]}!</h1>
          <p>Do que você precisa hoje?</p>
        </div>
        <input type="search" placeholder="Ex.: corte de cabelo, manicure, bolo…" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>

      <AtivarAvisos compacto />

      {retornos.map((r) => (
        <div key={r.servicoId} className="cartao chamada" style={{ padding: 14 }}>
          <Avatar nome={r.prof} foto={r.foto} tamanho={44} />
          <div className="item-corpo">
            <strong>Hora de repetir {r.servico}?</strong>
            <span className="suave">Faz {r.dias} dias desde a última com {r.prof.split(" ")[0]}.</span>
          </div>
          <Link href={`/reservar/${r.servicoId}`} className="botao botao-pequeno" style={{ flex: "none" }}>Reservar</Link>
        </div>
      ))}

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
        filtro === "fav" ? (
          <Vazio titulo="Você ainda não tem favoritos" texto="Toque no coração no perfil de um profissional para guardá-lo aqui." />
        ) : (
          <div className="cartao pilha centro" style={{ padding: 24 }}>
            <strong>{texto.trim() ? "Nenhum profissional encontrado" : "Ninguém nesta categoria ainda"}</strong>
            <p className="suave">Descreva o que você precisa e os profissionais que atendem o condomínio mandam propostas.</p>
            <Link href={linkOrcamento} className="botao">Pedir orçamento</Link>
          </div>
        )
      ) : (
        <div className="lista">
          {visiveis.map((p) => {
            const preco = precoMinimo(p);
            const e = est[p.id];
            return (
              <Link key={p.id} href={`/p/${p.id}`} className="item" style={{ alignItems: "flex-start" }}>
                <Avatar nome={p.perfil.nome} foto={p.perfil.foto_url} tamanho={56} />
                <div className="item-corpo">
                  <span className="item-titulo cortar">
                    {p.perfil.nome} {favoritos.includes(p.id) && <span style={{ color: "var(--terracota)" }}>♥</span>}
                  </span>
                  <span className="linha" style={{ gap: 6, justifyContent: "flex-start", flexWrap: "wrap" }}>
                    <span style={{ flex: "none" }}><EtiquetaCategoria slug={slugCategoria[p.categoria_id ?? 0]} nome={nomeCategoria[p.categoria_id ?? 0]} /></span>
                    {e?.destaque && <span className="selo selo-destaque" style={{ flex: "none" }}>★ Destaque</span>}
                  </span>
                  <Estrelas nota={p.nota_media} total={p.n_avaliacoes} />
                  <ProvaSocial est={e} curta />
                </div>
                {preco !== null && <div className="centro" style={{ flex: "none" }}><span className="suave" style={{ fontSize: 12 }}>a partir de</span><br /><span className="preco">{dinheiro(preco)}</span></div>}
              </Link>
            );
          })}
        </div>
      )}

      {profs !== null && visiveis.length > 0 && (
        <div className="cartao chamada chamada-petroleo" style={{ padding: 14 }}>
          <span className="chamada-icone">📝</span>
          <div className="item-corpo">
            <strong>Precisa de algo específico?</strong>
            <span className="suave">Descreva e receba propostas dos profissionais do condomínio.</span>
          </div>
          <Link href={linkOrcamento} className="botao botao-secundario botao-pequeno" style={{ flex: "none" }}>Pedir</Link>
        </div>
      )}
    </>
  );
}
