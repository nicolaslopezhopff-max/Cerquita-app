"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Avatar, Carregando, I } from "@/components/UI";
import { IconeMarca } from "@/components/Icones";
import { AtivarAvisos, Sino } from "@/components/Avisos";
import { dataSP, etiquetaDia, hora, precoCurto } from "@/lib/formatos";
import type { Categoria, ProfissionalLista } from "@/lib/tipos";
import { pontuar } from "@/lib/busca";
import { plural, useEstatisticas } from "@/lib/estatisticas";
import { estilo } from "@/components/Categorias";
import css from "@/components/Visual.module.css";

const CATEGORIAS_VISIVEIS = 8;
const OFERTAS_VISIVEIS = 3;

type Passada = {
  id: string; servico_id: string; profissional_id: string; inicio: string; status: string; confirmada_vizinho_em: string | null;
  servico: { nome: string; retorno_dias: number | null; ativo: boolean } | null;
  prof: { perfil: { nome: string; foto_url: string | null } } | null;
};
type Retorno = { servicoId: string; servico: string; prof: string; foto: string | null; dias: number };
type Proxima = { inicio: string; servico: string; detalhe: string };

export function Busca() {
  const { perfil } = useAuth();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [profs, setProfs] = useState<ProfissionalLista[] | null>(null);
  const [favoritos, setFavoritos] = useState<string[]>([]);
  const [passadas, setPassadas] = useState<Passada[]>([]);
  const [proxima, setProxima] = useState<Proxima | null>(null);
  const [condominio, setCondominio] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [categoria, setCategoria] = useState<number | null>(null);
  const [soFavoritos, setSoFavoritos] = useState(false);
  const [todasCategorias, setTodasCategorias] = useState(false);

  useEffect(() => {
    if (!perfil?.recinto_id) return;
    const sb = supabase();
    sb.from("categorias").select("*").order("ordem").then(({ data }) => setCategorias((data as Categoria[]) ?? []));
    sb.from("recintos").select("nome").eq("id", perfil.recinto_id).maybeSingle().then(({ data }) => setCondominio((data?.nome as string) ?? ""));
    sb.from("favoritos").select("profissional_id").then(({ data }) => setFavoritos((data ?? []).map((f) => f.profissional_id as string)));
    sb.from("profissionais")
      .select("id, bio, nota_media, n_avaliacoes, categoria_id, deslocamento_min, confirmacao_automatica, perfil:profiles!profissionais_id_fkey(nome, foto_url), servicos(nome, descricao, preco, ativo), produtos_encomenda(nome, descricao, preco_base, ativo), profissional_recintos!inner(recinto_id)")
      .eq("profissional_recintos.recinto_id", perfil.recinto_id)
      .order("nota_media", { ascending: false })
      .then(({ data }) => setProfs((data as unknown as ProfissionalLista[]) ?? []));
    // Para a próxima reserva e o "hora de repetir": últimos atendimentos e reservas futuras
    sb.from("reservas")
      .select("id, servico_id, profissional_id, inicio, status, confirmada_vizinho_em, servico:servicos(nome, retorno_dias, ativo), prof:profissionais(perfil:profiles!profissionais_id_fkey(nome, foto_url))")
      .eq("vizinho_id", perfil.id).in("status", ["concluida", "pendente", "confirmada"])
      .order("inicio", { ascending: false }).limit(60)
      .then(({ data }) => {
        const todas = (data as unknown as Passada[]) ?? [];
        setPassadas(todas);
        const agora = Date.now();
        const r = todas.filter((x) => x.status !== "concluida" && new Date(x.inicio).getTime() > agora)
          .sort((x, y) => x.inicio.localeCompare(y.inicio))[0];
        if (!r) { setProxima(null); return; }
        const prof = r.prof?.perfil.nome ?? "";
        // Mesma janela de 36 horas em que Reservas pede para confirmar a presença
        const pedirPresenca = r.status === "confirmada" && !r.confirmada_vizinho_em && new Date(r.inicio).getTime() - agora < 36 * 3600_000;
        setProxima({
          inicio: r.inicio, servico: r.servico?.nome ?? "Reserva",
          detalhe: r.status === "pendente" ? `Aguardando resposta de ${prof}` : pedirPresenca ? "Confirme que vai estar em casa" : `Com ${prof}`,
        });
      });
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

  // O que a pessoa buscou vem primeiro; o resto segue a ordem do profissional
  const ofertas = (p: ProfissionalLista) => {
    const todas = [
      ...p.servicos.filter((s) => s.ativo).map((s) => ({ nome: s.nome, preco: precoCurto(s.preco), minimo: false })),
      ...p.produtos_encomenda.filter((s) => s.ativo).map((s) => ({ nome: s.nome, preco: precoCurto(s.preco_base), minimo: true })),
    ];
    const pontos = (nome: string) => texto.trim() ? pontuar(texto, { textos: [nome] }) : 0;
    return todas.sort((a, b) => pontos(b.nome) - pontos(a.nome));
  };
  // Se a categoria escolhida estiver entre as escondidas, mantém todas abertas
  const abertas = todasCategorias || categorias.findIndex((c) => c.id === categoria) >= CATEGORIAS_VISIVEIS;
  const slugFiltro = categoria !== null ? slugCategoria[categoria] : undefined;
  const linkOrcamento = `/orcamentos/novo${slugFiltro ? `?categoria=${slugFiltro}` : ""}`;

  return (
    <div className={css.tela}>
      <div className={css.barra}>
        <div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div>
        <Sino claro />
      </div>
      <header className={css.topo}>
        <h1>{condominio === null ? "\u00a0" : condominio || `Olá, ${perfil?.nome.split(" ")[0]}`}</h1>
        <label className={css.campo}>
          {I.busca}
          <input type="search" aria-label="Buscar serviço ou profissional" placeholder="Serviço ou profissional" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
      </header>

      {proxima && (
        <Link href="/reservas" className={css.cartao}>
          <span className={css.dia}>
            <small>{etiquetaDia(proxima.inicio).rotulo}</small>
            <b>{etiquetaDia(proxima.inicio).numero}</b>
          </span>
          <div>
            <strong>{proxima.servico} às{"\u00a0"}{hora(proxima.inicio)}</strong>
            <p>{proxima.detalhe}</p>
          </div>
          {I.seta}
        </Link>
      )}

      <AtivarAvisos compacto />

      {retornos.map((r) => (
        <div key={r.servicoId} className={css.cartao}>
          <Avatar nome={r.prof} foto={r.foto} tamanho={52} />
          <div>
            <strong>Repetir {r.servico}?</strong>
            <p>Faz {r.dias} dias desde a última com {r.prof.split(" ")[0]}.</p>
          </div>
          <Link href={`/reservar/${r.servicoId}`} className={css.pilula}>Reservar</Link>
        </div>
      ))}

      <section>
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
              <span>{estilo(c.slug).icone}</span>
              {c.nome}
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className={css.titulo}><h2>Profissionais</h2></div>
        <div className={css.seletor}>
          <button aria-pressed={!soFavoritos} onClick={() => { setSoFavoritos(false); setCategoria(null); }}>Todos</button>
          <button aria-pressed={soFavoritos} onClick={() => setSoFavoritos(true)}>Favoritos</button>
        </div>

        {profs === null ? <Carregando /> : visiveis.length === 0 ? (
          <div className={`${css.grupo} ${css.vazio}`}>
            {soFavoritos ? (
              <>
                <strong>{favoritos.length ? "Nenhum favorito encontrado" : "Você ainda não tem favoritos"}</strong>
                <p>{favoritos.length ? "Tente outra busca ou outra categoria." : "Toque no coração no perfil de um profissional para guardá-lo aqui."}</p>
              </>
            ) : (
              <>
                <strong>{texto.trim() ? "Nenhum profissional encontrado" : "Ninguém nesta categoria ainda"}</strong>
                <p>Descreva o que você precisa e os profissionais que atendem o condomínio mandam propostas.</p>
                <Link href={linkOrcamento} className={css.botao}>Pedir orçamento</Link>
              </>
            )}
          </div>
        ) : (
          <>
            <ul className={css.grupo}>
              {visiveis.map((p) => {
                const lista = ofertas(p);
                const resto = lista.length - OFERTAS_VISIVEIS;
                const foto = p.perfil.foto_url;
                return (
                  <li key={p.id}>
                    <Link href={`/p/${p.id}`} className={css.prof}>
                      <div className={css.foto} style={foto ? { backgroundImage: `url(${foto})` } : undefined}>
                        {!foto && estilo(slugCategoria[p.categoria_id ?? 0]).icone}
                      </div>
                      <div>
                        <h3>{p.perfil.nome}{favoritos.includes(p.id) && I.coracaoCheio}</h3>
                        <p>{nomeCategoria[p.categoria_id ?? 0]}</p>
                        <p>
                          {p.n_avaliacoes
                            ? <><b>★ {Number(p.nota_media).toFixed(1).replace(".", ",")}</b> ({plural(p.n_avaliacoes, "avaliação", "avaliações")})</>
                            : "Novo no Cerquita"}
                          {est[p.id]?.destaque && <> <em>Destaque</em></>}
                        </p>
                      </div>
                      {I.seta}
                      {lista.length > 0 && (
                        <ul className={css.ofertas}>
                          {lista.slice(0, OFERTAS_VISIVEIS).map((o, i) => <li key={i}><span>{o.nome}</span><b>{o.minimo && <small>a partir de </small>}{o.preco}</b></li>)}
                          {resto > 0 && <li>Mais {plural(resto, "opção", "opções")}</li>}
                        </ul>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className={css.grupo}>
              <Link href={linkOrcamento} className={css.linha}>
                {I.lista}
                <div>
                  <h3>Pedir orçamento</h3>
                  <p>Descreva o serviço e receba propostas</p>
                </div>
                {I.seta}
              </Link>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
