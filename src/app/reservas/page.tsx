"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Etiqueta, Folha, STATUS_ENCOMENDA, STATUS_RESERVA, Topo, Vazio } from "@/components/UI";
import { dataCurta, dinheiro, hora, instante, quando } from "@/lib/formatos";
import type { Encomenda, Reserva } from "@/lib/tipos";

type Prof = { id: string; perfil: { nome: string; foto_url: string | null } };
type R = Reserva & { servico: { nome: string } | null; prof: Prof; avaliacoes: { id: string }[] };
type E = Encomenda & { produto: { nome: string } | null; prof: Prof; avaliacoes: { id: string }[] };

type Acao = { tipo: "cancelar"; r: R } | { tipo: "avaliar"; profId: string; reservaId?: string; encomendaId?: string; nome: string } | { tipo: "cancelar-enc"; e: E } | { tipo: "ausencia"; r: R };

export default function Reservas() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { perfil } = useAuth();
  const router = useRouter();
  const [aba, setAba] = useState<"proximas" | "encomendas" | "historico">("proximas");
  const [reservas, setReservas] = useState<R[] | null>(null);
  const [encomendas, setEncomendas] = useState<E[]>([]);
  const [acao, setAcao] = useState<Acao | null>(null);
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    if (perfil?.tipo === "profissional") router.replace("/inicio");
    const q = new URLSearchParams(window.location.search);
    if (q.get("nova")) setMsg({ tipo: "ok", texto: "Pedido enviado! O profissional vai confirmar o horário." });
    if (q.get("aba") === "encomendas") { setAba("encomendas"); setMsg({ tipo: "ok", texto: "Encomenda enviada! Você será avisado quando o profissional responder." }); }
  }, [perfil?.tipo, router]);

  const carregar = useCallback(async () => {
    const sb = supabase();
    const prof = "prof:profissionais(id, perfil:profiles!profissionais_id_fkey(nome, foto_url))";
    const [r, e] = await Promise.all([
      sb.from("reservas").select(`*, servico:servicos(nome), ${prof}, avaliacoes(id)`).order("inicio", { ascending: true }),
      sb.from("encomendas").select(`*, produto:produtos_encomenda(nome), ${prof}, avaliacoes(id)`).order("data_entrega", { ascending: true }),
    ]);
    setReservas((r.data as unknown as R[]) ?? []);
    setEncomendas((e.data as unknown as E[]) ?? []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function rodar(fn: () => PromiseLike<{ error: unknown }>, ok: string) {
    setMsg(null);
    const { error } = await fn();
    setAcao(null);
    if (error) setMsg({ tipo: "erro", texto: mensagemErro(error) });
    else { setMsg({ tipo: "ok", texto: ok }); carregar(); }
  }

  async function enviarAvaliacao() {
    if (acao?.tipo !== "avaliar" || !perfil || !nota) return;
    await rodar(() => supabase().from("avaliacoes").insert({
      vizinho_id: perfil.id, profissional_id: acao.profId, reserva_id: acao.reservaId ?? null,
      encomenda_id: acao.encomendaId ?? null, nota, comentario: comentario.trim() || null,
    }), "Obrigado pela avaliação!");
    setNota(0); setComentario("");
  }

  const agora = Date.now();
  const proximas = (reservas ?? []).filter((r) => ["pendente", "confirmada"].includes(r.status));
  const historico = (reservas ?? []).filter((r) => !["pendente", "confirmada"].includes(r.status)).reverse();
  const tarde = (r: R) => r.status === "confirmada" && new Date(r.inicio).getTime() - agora < 12 * 3600_000;

  function CartaoReserva({ r }: { r: R }) {
    const comecou = new Date(r.inicio).getTime() <= agora;
    const perto = new Date(r.inicio).getTime() - agora < 36 * 3600_000;
    return (
      <div className="cartao pilha" style={{ padding: 14, gap: 10 }}>
        <div className="linha" style={{ alignItems: "flex-start" }}>
          <Avatar nome={r.prof.perfil.nome} foto={r.prof.perfil.foto_url} />
          <div className="item-corpo">
            <span className="item-titulo">{r.servico?.nome}</span>
            <Link href={`/p/${r.prof.id}`} className="suave" style={{ fontWeight: 500 }}>{r.prof.perfil.nome}</Link>
            <span><strong>{quando(r.inicio)}</strong> às {hora(r.inicio)} · {dinheiro(r.preco)}</span>
          </div>
        </div>
        <div><Etiqueta mapa={STATUS_RESERVA} status={r.status} cancelTarde={r.cancelada_tarde} />
          {r.status === "confirmada" && r.confirmada_vizinho_em && <span className="etiqueta verde" style={{ marginLeft: 6 }}>Presença confirmada</span>}
        </div>
        {r.status === "confirmada" && !comecou && perto && !r.confirmada_vizinho_em && (
          <div className="aviso aviso-info">Você vai estar em casa? Confirme para o profissional ficar tranquilo.</div>
        )}
        <div className="acoes">
          {r.status === "confirmada" && !comecou && perto && !r.confirmada_vizinho_em && (
            <button className="botao botao-verde" onClick={() => rodar(() => supabase().rpc("confirmar_presenca", { p_id: r.id }), "Presença confirmada.")}>Confirmar presença</button>
          )}
          {["pendente", "confirmada"].includes(r.status) && !comecou && (
            <>
              {new Date(r.inicio).getTime() - agora > 12 * 3600_000 && (
                <Link href={`/reservar/${r.servico_id}?remarcar=${r.id}`} className="botao botao-secundario">Remarcar</Link>
              )}
              <button className="botao botao-perigo" onClick={() => setAcao({ tipo: "cancelar", r })}>Cancelar</button>
            </>
          )}
          {r.status === "confirmada" && comecou && (
            <button className="botao botao-secundario" onClick={() => setAcao({ tipo: "ausencia", r })}>O profissional não veio</button>
          )}
          {r.status === "concluida" && r.avaliacoes.length === 0 && (
            <button className="botao" onClick={() => setAcao({ tipo: "avaliar", profId: r.prof.id, reservaId: r.id, nome: r.prof.perfil.nome })}>Avaliar</button>
          )}
          {["pendente", "confirmada", "concluida"].includes(r.status) && (
            <button className="botao botao-secundario" onClick={async () => perfil && router.push(`/mensagens/${await abrirConversa(perfil.id, r.prof.id)}`)}>Mensagem</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <Casca>
      <Topo titulo="Minhas reservas" />
      <div className="abas">
        <button className={"aba" + (aba === "proximas" ? " ativa" : "")} onClick={() => setAba("proximas")}>Próximas</button>
        <button className={"aba" + (aba === "encomendas" ? " ativa" : "")} onClick={() => setAba("encomendas")}>Encomendas</button>
        <button className={"aba" + (aba === "historico" ? " ativa" : "")} onClick={() => setAba("historico")}>Histórico</button>
      </div>
      {msg && <div className={"aviso " + (msg.tipo === "ok" ? "aviso-ok" : "aviso-erro")}>{msg.texto}</div>}

      {reservas === null ? <Carregando /> : (
        <div className="lista">
          {aba === "proximas" && (proximas.length ? proximas.map((r) => <CartaoReserva key={r.id} r={r} />)
            : <Vazio titulo="Nenhuma reserva marcada" texto="Encontre um profissional na aba Buscar." />)}
          {aba === "historico" && (historico.length ? historico.map((r) => <CartaoReserva key={r.id} r={r} />)
            : <Vazio titulo="Seu histórico aparece aqui" />)}
          {aba === "encomendas" && (encomendas.length ? [...encomendas].reverse().map((e) => (
            <div key={e.id} className="cartao pilha" style={{ padding: 14, gap: 10 }}>
              <div className="linha" style={{ alignItems: "flex-start" }}>
                <Avatar nome={e.prof.perfil.nome} foto={e.prof.perfil.foto_url} />
                <div className="item-corpo">
                  <span className="item-titulo">{e.produto?.nome ?? "Encomenda"}</span>
                  <Link href={`/p/${e.prof.id}`} className="suave" style={{ fontWeight: 500 }}>{e.prof.perfil.nome}</Link>
                  <span>Entrega: <strong>{dataCurta(instante(e.data_entrega, "12:00"))}</strong>{e.preco != null && <> · {dinheiro(e.preco)}</>}</span>
                  {e.detalhes && <span className="suave" style={{ whiteSpace: "pre-wrap" }}>{e.detalhes}</span>}
                </div>
              </div>
              <div><Etiqueta mapa={STATUS_ENCOMENDA} status={e.status} /></div>
              <div className="acoes">
                {["solicitada", "aceita"].includes(e.status) && <button className="botao botao-perigo" onClick={() => setAcao({ tipo: "cancelar-enc", e })}>Cancelar</button>}
                {e.status === "entregue" && e.avaliacoes.length === 0 && (
                  <button className="botao" onClick={() => setAcao({ tipo: "avaliar", profId: e.prof.id, encomendaId: e.id, nome: e.prof.perfil.nome })}>Avaliar</button>
                )}
                <button className="botao botao-secundario" onClick={async () => perfil && router.push(`/mensagens/${await abrirConversa(perfil.id, e.prof.id)}`)}>Mensagem</button>
              </div>
            </div>
          )) : <Vazio titulo="Nenhuma encomenda" texto="Bolos, doces e comida por encomenda aparecem aqui." />)}
        </div>
      )}

      <Folha aberta={acao?.tipo === "cancelar"} aoFechar={() => setAcao(null)}>
        {acao?.tipo === "cancelar" && (
          <>
            <h2>Cancelar reserva?</h2>
            <p>{acao.r.servico?.nome} · {quando(acao.r.inicio)} às {hora(acao.r.inicio)}</p>
            {tarde(acao.r) && <div className="aviso aviso-erro">Faltam menos de 12 horas. O cancelamento vai contar como penalização.</div>}
            <button className="botao botao-perigo" onClick={() => rodar(() => supabase().rpc("cancelar_reserva", { p_id: acao.r.id }), "Reserva cancelada.")}>Sim, cancelar</button>
            <button className="botao botao-secundario" onClick={() => setAcao(null)}>Voltar</button>
          </>
        )}
      </Folha>
      <Folha aberta={acao?.tipo === "cancelar-enc"} aoFechar={() => setAcao(null)}>
        {acao?.tipo === "cancelar-enc" && (
          <>
            <h2>Cancelar encomenda?</h2>
            <button className="botao botao-perigo" onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: acao.e.id, p_status: "cancelada" }), "Encomenda cancelada.")}>Sim, cancelar</button>
            <button className="botao botao-secundario" onClick={() => setAcao(null)}>Voltar</button>
          </>
        )}
      </Folha>
      <Folha aberta={acao?.tipo === "ausencia"} aoFechar={() => setAcao(null)}>
        {acao?.tipo === "ausencia" && (
          <>
            <h2>O profissional não apareceu?</h2>
            <p className="suave">Isso fica registrado como penalização para o profissional. Use só se ele realmente não veio.</p>
            <button className="botao botao-perigo" onClick={() => rodar(() => supabase().rpc("finalizar_reserva", { p_id: acao.r.id, p_status: "ausencia_profissional" }), "Registrado. Sentimos muito pelo transtorno.")}>Confirmar</button>
            <button className="botao botao-secundario" onClick={() => setAcao(null)}>Voltar</button>
          </>
        )}
      </Folha>
      <Folha aberta={acao?.tipo === "avaliar"} aoFechar={() => setAcao(null)}>
        {acao?.tipo === "avaliar" && (
          <>
            <h2>Como foi com {acao.nome.split(" ")[0]}?</h2>
            <div className="notas-input">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={n <= nota ? "ativa" : ""} onClick={() => setNota(n)} aria-label={`${n} estrelas`}>★</button>
              ))}
            </div>
            <textarea rows={3} placeholder="Conte como foi (opcional)" value={comentario} onChange={(e) => setComentario(e.target.value)} />
            <button className="botao" disabled={!nota} onClick={enviarAvaliacao}>Enviar avaliação</button>
          </>
        )}
      </Folha>
    </Casca>
  );
}
