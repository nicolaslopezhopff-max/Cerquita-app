"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Carregando, Casca, Folha, Topo, Vazio } from "@/components/UI";
import { EtiquetaCategoria } from "@/components/Categorias";
import { dataCurta, dinheiro, hora, quando } from "@/lib/formatos";

type Pedido = {
  id: string; vizinho_id: string; titulo: string; descricao: string | null; quando: string | null; foto_url: string | null;
  torre: string | null; status: string; created_at: string; expira_em: string; categoria: { nome: string; slug: string } | null;
};
type MinhaProposta = { id: string; pedido_id: string; valor: number | null; mensagem: string; status: string; created_at: string };
type Form = { pedido: Pedido; valor: string; mensagem: string; quando: string };

export default function Orcamentos() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

/** Profissional: pedidos de orçamento do condomínio na sua categoria e as propostas enviadas */
function Conteudo() {
  const { perfil } = useAuth();
  const router = useRouter();
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [minhas, setMinhas] = useState<MinhaProposta[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    if (!perfil) return;
    const sb = supabase();
    const [p, m] = await Promise.all([
      sb.from("pedidos").select("id, vizinho_id, titulo, descricao, quando, foto_url, torre, status, created_at, expira_em, categoria:categorias(nome, slug)").order("created_at", { ascending: false }).limit(60),
      sb.from("propostas").select("id, pedido_id, valor, mensagem, status, created_at").eq("profissional_id", perfil.id),
    ]);
    setPedidos((p.data as unknown as Pedido[]) ?? []);
    setMinhas((m.data as MinhaProposta[]) ?? []);
  }, [perfil]);

  useEffect(() => {
    if (perfil?.tipo === "vizinho") { router.replace("/reservas?aba=orcamentos"); return; }
    carregar();
  }, [perfil?.tipo, router, carregar]);

  async function enviar() {
    if (!form || !perfil || !form.mensagem.trim()) return;
    setEnviando(true);
    const valor = form.valor.trim() ? Number(form.valor.replace(/\./g, "").replace(",", ".")) : null;
    const { error } = await supabase().from("propostas").insert({
      pedido_id: form.pedido.id, profissional_id: perfil.id, valor: valor != null && !Number.isNaN(valor) ? valor : null,
      mensagem: form.mensagem.trim(), quando: form.quando.trim() || null,
    });
    setEnviando(false);
    if (error) { setMsg({ tipo: "erro", texto: error.code === "23505" ? "Você já enviou uma proposta para este pedido." : mensagemErro(error) }); setForm(null); return; }
    setForm(null);
    setMsg({ tipo: "ok", texto: "Proposta enviada! O morador recebe um aviso agora." });
    carregar();
  }

  async function conversar(vizinhoId: string) {
    if (!perfil) return;
    try { router.push(`/mensagens/${await abrirConversa(vizinhoId, perfil.id)}`); }
    catch (e) { setMsg({ tipo: "erro", texto: mensagemErro(e) }); }
  }

  if (pedidos === null) return <Casca><Topo titulo="Pedidos de orçamento" voltar="/inicio" /><Carregando /></Casca>;

  const agora = Date.now();
  const proposta = (pedidoId: string) => minhas.find((m) => m.pedido_id === pedidoId);
  const abertos = pedidos.filter((p) => p.status === "aberto" && new Date(p.expira_em).getTime() > agora && !proposta(p.id));
  const respondidos = pedidos.filter((p) => proposta(p.id));

  return (
    <Casca>
      <Topo titulo="Pedidos de orçamento" voltar="/inicio" />
      <p className="suave">Moradores do condomínio descrevendo o que precisam na sua área. Mande uma proposta com preço: quem responde primeiro costuma ser escolhido.</p>
      {msg && <div className={"aviso " + (msg.tipo === "ok" ? "aviso-ok" : "aviso-erro")}>{msg.texto}</div>}

      <div className="secao">
        <span className="secao-titulo">Esperando proposta ({abertos.length})</span>
        {abertos.length === 0 ? <Vazio titulo="Nenhum pedido aberto agora" texto="Você recebe um aviso quando um morador pedir um orçamento na sua área." /> : abertos.map((p) => (
          <div key={p.id} className="cartao pilha" style={{ padding: 14, gap: 8 }}>
            <div className="linha" style={{ gap: 6, justifyContent: "flex-start", flexWrap: "wrap" }}>
              <span style={{ flex: "none" }}><EtiquetaCategoria slug={p.categoria?.slug} nome={p.categoria?.nome} /></span>
              <span className="suave" style={{ flex: "none" }}>{quando(p.created_at)} às {hora(p.created_at)} · torre {p.torre ?? "?"}</span>
            </div>
            <strong style={{ fontSize: 17 }}>{p.titulo}</strong>
            {p.descricao && <p style={{ whiteSpace: "pre-wrap" }}>{p.descricao}</p>}
            {p.quando && <span className="suave">Para quando: {p.quando}</span>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.foto_url && <img src={p.foto_url} alt="Foto do pedido" className="foto-pedido" />}
            <button className="botao" onClick={() => setForm({ pedido: p, valor: "", mensagem: "", quando: "" })}>Enviar proposta</button>
          </div>
        ))}
      </div>

      {respondidos.length > 0 && (
        <div className="secao">
          <span className="secao-titulo">Suas propostas</span>
          {respondidos.map((p) => {
            const m = proposta(p.id)!;
            const etiqueta = m.status === "aceita" ? ["verde", "Aceita! Combine os detalhes"]
              : m.status === "recusada" ? ["", "O morador escolheu outra"]
              : p.status === "cancelado" ? ["", "Pedido cancelado"]
              : new Date(p.expira_em).getTime() < agora ? ["", "Pedido expirou"] : ["amarela", "Aguardando o morador"];
            return (
              <div key={p.id} className="cartao pilha" style={{ padding: 14, gap: 6 }}>
                <strong>{p.titulo}</strong>
                <span className="suave">Sua proposta: {m.valor != null ? dinheiro(m.valor) : "a combinar"} · {dataCurta(m.created_at)}</span>
                <span className={"etiqueta " + etiqueta[0]} style={{ alignSelf: "flex-start" }}>{etiqueta[1]}</span>
                {m.status === "aceita" && <button className="botao botao-verde" onClick={() => conversar(p.vizinho_id)}>Abrir conversa</button>}
              </div>
            );
          })}
        </div>
      )}

      <Folha aberta={!!form} aoFechar={() => setForm(null)}>
        {form && (
          <>
            <h2>Proposta: {form.pedido.titulo}</h2>
            <div className="campo">
              <label htmlFor="valor">Preço (R$)</label>
              <input id="valor" inputMode="decimal" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} placeholder="Deixe vazio para combinar depois" />
            </div>
            <div className="campo">
              <label htmlFor="mensagem">Mensagem</label>
              <textarea id="mensagem" rows={4} maxLength={1000} value={form.mensagem} onChange={(e) => setForm({ ...form, mensagem: e.target.value })}
                placeholder="O que está incluído, material, quanto tempo leva, sua experiência com isso…" />
            </div>
            <div className="campo">
              <label htmlFor="quando">Quando você pode? (opcional)</label>
              <input id="quando" maxLength={120} value={form.quando} onChange={(e) => setForm({ ...form, quando: e.target.value })} placeholder="Ex.: sábado às 9h, qualquer dia à tarde" />
            </div>
            <button className="botao" disabled={!form.mensagem.trim() || enviando} onClick={enviar}>{enviando ? "Enviando…" : "Enviar proposta"}</button>
          </>
        )}
      </Folha>
    </Casca>
  );
}
