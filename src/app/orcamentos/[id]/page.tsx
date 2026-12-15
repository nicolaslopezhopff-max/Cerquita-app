"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useEstatisticas } from "@/lib/estatisticas";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Estrelas, Folha, Topo, Vazio } from "@/components/UI";
import { ProvaSocial, Selos } from "@/components/Selos";
import { EtiquetaCategoria } from "@/components/Categorias";
import { dataCurta, dinheiro, hora, quando as quandoTxt } from "@/lib/formatos";

type Pedido = {
  id: string; titulo: string; descricao: string | null; quando: string | null; foto_url: string | null; status: string;
  created_at: string; expira_em: string; categoria: { nome: string; slug: string } | null;
};
type Proposta = {
  id: string; valor: number | null; mensagem: string; quando: string | null; status: string; created_at: string; profissional_id: string;
  prof: { id: string; nota_media: number; n_avaliacoes: number; perfil: { nome: string; foto_url: string | null } } | null;
};

export default function PedidoOrcamento() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const { perfil } = useAuth();
  const router = useRouter();
  const [pedido, setPedido] = useState<Pedido | null | undefined>(undefined);
  const [propostas, setPropostas] = useState<Proposta[]>([]);
  const [aceitar, setAceitar] = useState<Proposta | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const est = useEstatisticas(propostas.map((p) => p.profissional_id));

  const carregar = useCallback(async () => {
    const sb = supabase();
    const [p, pr] = await Promise.all([
      sb.from("pedidos").select("id, titulo, descricao, quando, foto_url, status, created_at, expira_em, categoria:categorias(nome, slug)").eq("id", id).maybeSingle(),
      sb.from("propostas").select("*, prof:profissionais(id, nota_media, n_avaliacoes, perfil:profiles!profissionais_id_fkey(nome, foto_url))").eq("pedido_id", id).order("created_at"),
    ]);
    setPedido((p.data as unknown as Pedido) ?? null);
    setPropostas((pr.data as unknown as Proposta[]) ?? []);
  }, [id]);

  useEffect(() => {
    if (perfil?.tipo === "profissional") { router.replace("/orcamentos"); return; }
    if (new URLSearchParams(window.location.search).get("novo")) {
      setMsg({ tipo: "ok", texto: "Pedido enviado! Avisamos os profissionais. Você recebe um aviso a cada proposta." });
    }
    carregar();
    const sb = supabase();
    const canal = sb.channel("propostas-" + id)
      .on("postgres_changes", { event: "*", schema: "public", table: "propostas", filter: `pedido_id=eq.${id}` }, () => carregar())
      .subscribe();
    return () => { sb.removeChannel(canal); };
  }, [id, carregar, perfil?.tipo, router]);

  async function confirmarAceite() {
    if (!aceitar) return;
    const { data, error } = await supabase().rpc("aceitar_proposta", { p_proposta: aceitar.id });
    setAceitar(null);
    if (error) { setMsg({ tipo: "erro", texto: mensagemErro(error) }); return; }
    router.push(`/mensagens/${data}`);
  }

  async function cancelarPedido() {
    const { error } = await supabase().rpc("cancelar_pedido", { p_pedido: id });
    setCancelar(false);
    if (error) setMsg({ tipo: "erro", texto: mensagemErro(error) });
    else { setMsg({ tipo: "ok", texto: "Pedido cancelado." }); carregar(); }
  }

  if (pedido === undefined) return <Casca><Carregando /></Casca>;
  if (pedido === null) return <Casca><Topo titulo="Orçamento" voltar /><Vazio titulo="Pedido não encontrado" /></Casca>;

  const expirado = pedido.status === "aberto" && new Date(pedido.expira_em).getTime() < Date.now();
  const aberto = pedido.status === "aberto" && !expirado;

  return (
    <Casca>
      <Topo titulo="Orçamento" voltar="/reservas?aba=orcamentos" />
      {msg && <div className={"aviso " + (msg.tipo === "ok" ? "aviso-ok" : "aviso-erro")}>{msg.texto}</div>}
      <div className="cartao pilha">
        <div className="linha" style={{ gap: 6, justifyContent: "flex-start", flexWrap: "wrap" }}>
          <span style={{ flex: "none" }}><EtiquetaCategoria slug={pedido.categoria?.slug} nome={pedido.categoria?.nome} /></span>
          <span className={"etiqueta " + (aberto ? "amarela" : pedido.status === "contratado" ? "verde" : "")} style={{ flex: "none" }}>
            {aberto ? "Recebendo propostas" : expirado ? "Expirado" : pedido.status === "contratado" ? "Contratado" : "Cancelado"}
          </span>
        </div>
        <h2>{pedido.titulo}</h2>
        {pedido.descricao && <p style={{ whiteSpace: "pre-wrap" }}>{pedido.descricao}</p>}
        {pedido.quando && <span className="suave">Para quando: {pedido.quando}</span>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {pedido.foto_url && <img src={pedido.foto_url} alt="Foto do pedido" className="foto-pedido" />}
        <span className="suave" style={{ fontSize: 13 }}>
          Pedido em {dataCurta(pedido.created_at)}{aberto && ` · aberto até ${quandoTxt(pedido.expira_em).toLowerCase()} às ${hora(pedido.expira_em)}`}
        </span>
      </div>

      <div className="secao">
        <span className="secao-titulo">Propostas ({propostas.length})</span>
        {propostas.length === 0 ? (
          <Vazio titulo={aberto ? "Esperando propostas" : "Nenhuma proposta"} texto={aberto ? "Os profissionais já foram avisados. Você recebe um aviso a cada proposta nova." : undefined} />
        ) : propostas.map((p) => (
          <div key={p.id} className="cartao pilha" style={{ padding: 14, gap: 10, borderColor: p.status === "aceita" ? "var(--verde)" : undefined, opacity: p.status === "recusada" ? 0.6 : 1 }}>
            <div className="linha" style={{ alignItems: "flex-start" }}>
              <Avatar nome={p.prof?.perfil.nome} foto={p.prof?.perfil.foto_url} />
              <div className="item-corpo">
                <Link href={`/p/${p.profissional_id}`} className="item-titulo" style={{ color: "var(--texto)" }}>{p.prof?.perfil.nome}</Link>
                <Estrelas nota={p.prof?.nota_media ?? 0} total={p.prof?.n_avaliacoes} />
                <ProvaSocial est={est[p.profissional_id]} curta />
              </div>
              <span className="preco" style={{ flex: "none", fontSize: 18 }}>{p.valor != null ? dinheiro(p.valor) : "A combinar"}</span>
            </div>
            <Selos est={est[p.profissional_id]} />
            <p style={{ whiteSpace: "pre-wrap" }}>{p.mensagem}</p>
            {p.quando && <span className="suave">Disponibilidade: {p.quando}</span>}
            {p.status === "aceita" && <span className="etiqueta verde" style={{ alignSelf: "flex-start" }}>Você escolheu esta proposta</span>}
            {aberto && p.status === "enviada" && (
              <div className="acoes">
                <button className="botao botao-verde" onClick={() => setAceitar(p)}>Aceitar</button>
                <Link href={`/p/${p.profissional_id}`} className="botao botao-secundario">Ver perfil</Link>
              </div>
            )}
          </div>
        ))}
      </div>

      {aberto && <button className="botao botao-texto" style={{ alignSelf: "center", color: "var(--texto-suave)" }} onClick={() => setCancelar(true)}>Cancelar pedido</button>}

      <Folha aberta={!!aceitar} aoFechar={() => setAceitar(null)}>
        {aceitar && (
          <>
            <h2>Aceitar a proposta de {aceitar.prof?.perfil.nome.split(" ")[0]}?</h2>
            <p className="suave">Abrimos uma conversa para vocês combinarem dia e detalhes. As outras propostas são recusadas automaticamente e os profissionais são avisados.</p>
            <button className="botao botao-verde" onClick={confirmarAceite}>Aceitar e conversar</button>
            <button className="botao botao-secundario" onClick={() => setAceitar(null)}>Voltar</button>
          </>
        )}
      </Folha>
      <Folha aberta={cancelar} aoFechar={() => setCancelar(false)}>
        <h2>Cancelar este pedido?</h2>
        <p className="suave">Os profissionais deixam de ver o pedido.</p>
        <button className="botao botao-perigo" onClick={cancelarPedido}>Sim, cancelar</button>
        <button className="botao botao-secundario" onClick={() => setCancelar(false)}>Voltar</button>
      </Folha>
    </Casca>
  );
}
