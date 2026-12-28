"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Avatar, Carregando, I } from "@/components/UI";
import { IconeMarca } from "@/components/Icones";
import { AtivarAvisos, Sino } from "@/components/Avisos";
import { dataSP, dinheiro } from "@/lib/formatos";
import type { Categoria, ProfissionalLista } from "@/lib/tipos";
import { pontuar } from "@/lib/busca";
import { plural, useEstatisticas } from "@/lib/estatisticas";
import { estilo } from "@/components/Categorias";
import css from "./Busca.module.css";

const CATEGORIAS_VISIVEIS = 8;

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
  const [categoria, setCategoria] = useState<number | null>(null);
  const [soFavoritos, setSoFavoritos] = useState(false);
  const [todasCategorias, setTodasCategorias] = useState(false);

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
    .filter((p) => (!soFavoritos || favoritos.includes(p.id)) && (categoria === null || p.categoria_id === categoria))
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
  const nomesServicos = (p: ProfissionalLista) =>
    [...p.servicos, ...p.produtos_encomenda].filter((s) => s.ativo).map((s) => s.nome).join(", ") || nomeCategoria[p.categoria_id ?? 0];
  // Se a categoria escolhida estiver entre as escondidas, mantém todas abertas
  const abertas = todasCategorias || categorias.findIndex((c) => c.id === categoria) >= CATEGORIAS_VISIVEIS;
  const slugFiltro = categoria !== null ? slugCategoria[categoria] : undefined;
  const linkOrcamento = `/orcamentos/novo${slugFiltro ? `?categoria=${slugFiltro}` : ""}`;

  return (
    <div className={css.inicio}>
      <header className={css.cabecalho}>
        <div className={css.barra}>
          <div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div>
          <Sino claro />
        </div>
        <h1 className={css.ola}>Olá, {perfil?.nome.split(" ")[0]}</h1>
        <label className={css.campo}>
          {I.busca}
          <input type="search" aria-label="Buscar serviço ou profissional" placeholder="Do que você precisa hoje?" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
      </header>

      <AtivarAvisos compacto />

      {retornos.map((r) => (
        <div key={r.servicoId} className="cartao chamada">
          <Avatar nome={r.prof} foto={r.foto} tamanho={44} />
          <div className="item-corpo">
            <strong>Hora de repetir {r.servico}?</strong>
            <span className="suave">Faz {r.dias} dias desde a última com {r.prof.split(" ")[0]}.</span>
          </div>
          <Link href={`/reservar/${r.servicoId}`} className={css.pedirBotao}>Reservar</Link>
        </div>
      ))}

      <section className={css.bloco}>
        <div className={css.titulo}>
          <h2>Categorias</h2>
          {categorias.length > CATEGORIAS_VISIVEIS && (
            <button aria-expanded={abertas} onClick={() => {
              // Ao recolher, solta uma categoria que ficaria escondida
              if (abertas && categorias.findIndex((c) => c.id === categoria) >= CATEGORIAS_VISIVEIS) setCategoria(null);
              setTodasCategorias(!abertas);
            }}>{abertas ? "Ver menos" : "Ver todas"}</button>
          )}
        </div>
        <div className={css.categorias}>
          {(abertas ? categorias : categorias.slice(0, CATEGORIAS_VISIVEIS)).map((c) => (
            <button key={c.id} aria-pressed={categoria === c.id} onClick={() => setCategoria(categoria === c.id ? null : c.id)}>
              {estilo(c.slug).icone}
              {c.nome}
            </button>
          ))}
        </div>
      </section>

      <section className={css.bloco}>
        <div className={css.titulo}><h2>Profissionais do condomínio</h2></div>
        <div className={css.abas}>
          <button aria-pressed={!soFavoritos} onClick={() => { setSoFavoritos(false); setCategoria(null); }}>Todos</button>
          <button aria-pressed={soFavoritos} onClick={() => setSoFavoritos(true)}>Favoritos</button>
        </div>

        {profs === null ? <Carregando /> : visiveis.length === 0 ? (
          soFavoritos ? (
            <div className={css.vazio}>
              <strong>{favoritos.length ? "Nenhum favorito encontrado" : "Você ainda não tem favoritos"}</strong>
              <p>{favoritos.length ? "Tente outra busca ou outra categoria." : "Toque no coração no perfil de um profissional para guardá-lo aqui."}</p>
            </div>
          ) : (
            <div className={css.vazio}>
              <strong>{texto.trim() ? "Nenhum profissional encontrado" : "Ninguém nesta categoria ainda"}</strong>
              <p>Descreva o que você precisa e os profissionais que atendem o condomínio mandam propostas.</p>
              <Link href={linkOrcamento} className={css.pedirBotao}>Pedir orçamento</Link>
            </div>
          )
        ) : (
          <ul className={css.lista}>
            {visiveis.map((p) => {
              const preco = precoMinimo(p);
              const foto = p.perfil.foto_url;
              return (
                <li key={p.id}>
                  <Link href={`/p/${p.id}`} className={css.prof}>
                    <div className={css.foto} style={foto ? { backgroundImage: `url(${foto})` } : undefined}>
                      {!foto && estilo(slugCategoria[p.categoria_id ?? 0]).icone}
                    </div>
                    <div className={css.dados}>
                      <div className={css.texto}>
                        <div className={css.nome}><span>{p.perfil.nome}</span>{favoritos.includes(p.id) && I.coracaoCheio}</div>
                        <div className={css.servicos}>{nomesServicos(p)}</div>
                        <div className={css.nota}>
                          {p.n_avaliacoes
                            ? <span>★ {Number(p.nota_media).toFixed(1).replace(".", ",")} <small>({plural(p.n_avaliacoes, "avaliação", "avaliações")})</small></span>
                            : <small>Novo no Cerquita</small>}
                          {est[p.id]?.destaque && <strong>Destaque</strong>}
                        </div>
                      </div>
                      {preco !== null && <div className={css.preco}>a partir de<strong>{dinheiro(preco)}</strong></div>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {profs !== null && visiveis.length > 0 && (
        <section className={`${css.bloco} ${css.pedir}`}>
          <p><strong>Não achou o que precisa?</strong>Descreva o serviço e receba propostas.</p>
          <Link href={linkOrcamento} className={css.pedirBotao}>Pedir orçamento</Link>
        </section>
      )}
    </div>
  );
}
