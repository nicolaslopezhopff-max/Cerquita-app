"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Carregando, Casca, Folha } from "@/components/UI";
import { IconeVoltar } from "@/components/Icones";
import { Recado, type Msg } from "@/components/Recado";
import css from "@/components/Telas.module.css";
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
  const [msg, setMsg] = useState<Msg>(null);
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

  const barra = (
    <div className={css.barraPerfil}>
      <button aria-label="Voltar" onClick={() => router.push("/inicio")}><IconeVoltar tamanho={26} /></button>
      <h1>Pedidos de orçamento</h1>
    </div>
  );

  if (pedidos === null) return <Casca><div className={css.tela}>{barra}<Carregando /></div></Casca>;

  const agora = Date.now();
  const proposta = (pedidoId: string) => minhas.find((m) => m.pedido_id === pedidoId);
  const abertos = pedidos.filter((p) => p.status === "aberto" && new Date(p.expira_em).getTime() > agora && !proposta(p.id));
  const respondidos = pedidos.filter((p) => proposta(p.id));

  return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <Recado msg={msg} setMsg={setMsg} />
        <section className={css.bloco}>
          <p className={css.informe}>Moradores do condomínio descrevendo o que precisam na sua área. Mande uma proposta com preço: quem responde primeiro costuma ser escolhido.</p>
        </section>

        <h2 className={css.tituloSolto}>Esperando proposta</h2>
        {abertos.length === 0 && (
          <section className={`${css.bloco} ${css.vazio}`}><strong>Nenhum pedido aberto agora</strong><p>Você recebe um aviso quando um morador pedir um orçamento na sua área.</p></section>
        )}
        {abertos.map((p) => (
          <section key={p.id} className={`${css.bloco} ${css.reserva} ${css.anuncio}`}>
            <h3>{p.titulo}</h3>
            <p>{p.categoria && `${p.categoria.nome}, `}torre {p.torre ?? "?"}, {quando(p.created_at).toLowerCase()} às {hora(p.created_at)}</p>
            {p.descricao && <p className={css.bio}>{p.descricao}</p>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.foto_url && <img src={p.foto_url} alt="Foto do pedido" className={css.fotoPedido} />}
            {p.quando && <p>Para quando: {p.quando}</p>}
            <button className={`${css.botao} ${css.largo}`} onClick={() => setForm({ pedido: p, valor: "", mensagem: "", quando: "" })}>Enviar proposta</button>
          </section>
        ))}

        {respondidos.length > 0 && (
          <section className={css.bloco}>
            <div className={css.titulo}><h2>Suas propostas</h2></div>
            <ul className={css.linhas}>
              {respondidos.map((p) => {
                const m = proposta(p.id)!;
                const [cor, texto] = m.status === "aceita" ? [css.verde, "Aceita! Combine os detalhes"]
                  : m.status === "recusada" ? ["", "O morador escolheu outra"]
                  : p.status === "cancelado" ? ["", "Pedido cancelado"]
                  : new Date(p.expira_em).getTime() < agora ? ["", "Pedido expirou"] : [css.amarela, "Aguardando o morador"];
                return (
                  <li key={p.id}>
                    <div>
                      <h3>{p.titulo}</h3>
                      <p>{m.valor != null ? dinheiro(m.valor) : "Preço a combinar"}, enviada em {dataCurta(m.created_at)}</p>
                      <p className={`${css.estado} ${cor}`}>{texto}</p>
                    </div>
                    {m.status === "aceita" && <button className={css.reservar} onClick={() => conversar(p.vizinho_id)}>Conversar</button>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <Folha aberta={!!form} aoFechar={() => setForm(null)}>
          {form && (
            <div className={`${css.formulario} ${css.naFolha}`}>
              <h2>Sua proposta</h2>
              <p>{form.pedido.titulo}</p>
              <div>
                <label htmlFor="valor">Preço (R$)</label>
                <input id="valor" inputMode="decimal" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} placeholder="Deixe vazio para combinar" />
              </div>
              <div>
                <label htmlFor="mensagem">Mensagem</label>
                <textarea id="mensagem" rows={4} maxLength={1000} value={form.mensagem} onChange={(e) => setForm({ ...form, mensagem: e.target.value })}
                  placeholder="O que está incluído, material, quanto tempo leva, sua experiência com isso…" />
              </div>
              <div>
                <label htmlFor="quando">Quando você pode? (opcional)</label>
                <input id="quando" maxLength={120} value={form.quando} onChange={(e) => setForm({ ...form, quando: e.target.value })} placeholder="Ex.: sábado às 9h" />
              </div>
              <button className={css.botao} disabled={!form.mensagem.trim() || enviando} onClick={enviar}>{enviando ? "Enviando…" : "Enviar proposta"}</button>
            </div>
          )}
        </Folha>
      </div>
    </Casca>
  );
}
