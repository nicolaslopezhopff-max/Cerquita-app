"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Carregando, Casca, Folha, I, Topo } from "@/components/UI";
import { DIAS_SEMANA, dataSP, diaCurto, hora, instante } from "@/lib/formatos";
import type { Disponibilidade } from "@/lib/tipos";

type Faixa = { inicio: string; fim: string };
type Bloqueio = { id: string; inicio: string; fim: string; motivo: string | null };
const ORDEM = [1, 2, 3, 4, 5, 6, 0];

export default function Horarios() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { perfil } = useAuth();
  const [semana, setSemana] = useState<Record<number, Faixa[]> | null>(null);
  const [deslocamento, setDeslocamento] = useState(20);
  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([]);
  const [novoBloq, setNovoBloq] = useState<{ data: string; inteiro: boolean; de: string; ate: string; motivo: string } | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    if (!perfil) return;
    const sb = supabase();
    const [d, p, b] = await Promise.all([
      sb.from("disponibilidade").select("*").eq("profissional_id", perfil.id).order("hora_inicio"),
      sb.from("profissionais").select("deslocamento_min").eq("id", perfil.id).single(),
      sb.from("bloqueios").select("*").eq("profissional_id", perfil.id).gte("fim", new Date().toISOString()).order("inicio"),
    ]);
    const s: Record<number, Faixa[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    for (const x of (d.data as Disponibilidade[]) ?? []) s[x.dia_semana].push({ inicio: x.hora_inicio.slice(0, 5), fim: x.hora_fim.slice(0, 5) });
    setSemana(s);
    setDeslocamento(p.data?.deslocamento_min ?? 20);
    setBloqueios((b.data as Bloqueio[]) ?? []);
  }, [perfil]);
  useEffect(() => { carregar(); }, [carregar]);

  function mudar(dia: number, i: number, campo: keyof Faixa, valor: string) {
    if (!semana) return;
    setSemana({ ...semana, [dia]: semana[dia].map((f, j) => (j === i ? { ...f, [campo]: valor } : f)) });
  }

  async function salvar() {
    if (!semana || !perfil) return;
    setMsg(null);
    for (const d of ORDEM) for (const f of semana[d]) {
      if (!f.inicio || !f.fim || f.fim <= f.inicio) { setMsg({ tipo: "erro", texto: `${DIAS_SEMANA[d]}: o fim precisa ser depois do início.` }); return; }
    }
    setSalvando(true);
    const sb = supabase();
    const linhas = ORDEM.flatMap((d) => semana[d].map((f) => ({ profissional_id: perfil.id, dia_semana: d, hora_inicio: f.inicio, hora_fim: f.fim })));
    const del = await sb.from("disponibilidade").delete().eq("profissional_id", perfil.id);
    const ins = linhas.length ? await sb.from("disponibilidade").insert(linhas) : { error: null };
    const up = await sb.from("profissionais").update({ deslocamento_min: deslocamento }).eq("id", perfil.id);
    setSalvando(false);
    const error = del.error || ins.error || up.error;
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: "Horários salvos." });
  }

  async function adicionarBloqueio() {
    if (!novoBloq || !perfil) return;
    const ini = instante(novoBloq.data, novoBloq.inteiro ? "00:00" : novoBloq.de);
    const fim = novoBloq.inteiro ? instante(novoBloq.data, "23:59") : instante(novoBloq.data, novoBloq.ate);
    if (fim <= ini) { setMsg({ tipo: "erro", texto: "O fim precisa ser depois do início." }); return; }
    const { error } = await supabase().from("bloqueios").insert({ profissional_id: perfil.id, inicio: ini.toISOString(), fim: fim.toISOString(), motivo: novoBloq.motivo || null });
    if (error) { setMsg({ tipo: "erro", texto: mensagemErro(error) }); return; }
    setNovoBloq(null); carregar();
  }

  if (!semana) return <Casca><Topo titulo="Horários" /><Carregando /></Casca>;

  return (
    <Casca>
      <Topo titulo="Meus horários" />
      <p className="suave">Quando você atende. Os moradores só veem horários livres dentro destas faixas.</p>
      {msg && <div className={"aviso " + (msg.tipo === "ok" ? "aviso-ok" : "aviso-erro")}>{msg.texto}</div>}

      <div className="lista">
        {ORDEM.map((d) => (
          <div key={d} className="cartao pilha" style={{ padding: 14, gap: 8 }}>
            <label className="interruptor">
              <strong>{DIAS_SEMANA[d]}</strong>
              <input type="checkbox" checked={semana[d].length > 0}
                onChange={(e) => setSemana({ ...semana, [d]: e.target.checked ? [{ inicio: "09:00", fim: "18:00" }] : [] })} />
            </label>
            {semana[d].map((f, i) => (
              <div key={i} className="linha">
                <input type="time" value={f.inicio} onChange={(e) => mudar(d, i, "inicio", e.target.value)} />
                <span style={{ flex: "none" }}>até</span>
                <input type="time" value={f.fim} onChange={(e) => mudar(d, i, "fim", e.target.value)} />
                <button className="botao botao-texto" style={{ flex: "none" }} aria-label="Remover faixa"
                  onClick={() => setSemana({ ...semana, [d]: semana[d].filter((_, j) => j !== i) })}>✕</button>
              </div>
            ))}
            {semana[d].length > 0 && (
              <button className="botao botao-texto" style={{ alignSelf: "flex-start", paddingLeft: 0 }}
                onClick={() => setSemana({ ...semana, [d]: [...semana[d], { inicio: "14:00", fim: "18:00" }] })}>{I.mais} Outra faixa (ex.: depois do almoço)</button>
            )}
          </div>
        ))}
      </div>

      <div className="campo">
        <label>Tempo de deslocamento entre condomínios</label>
        <select value={deslocamento} onChange={(e) => setDeslocamento(Number(e.target.value))}>
          {[0, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
        </select>
        <span className="ajuda">Deixamos esse intervalo livre entre atendimentos em condomínios diferentes.</span>
      </div>
      <button className="botao" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar horários"}</button>

      <div className="secao">
        <div className="linha" style={{ justifyContent: "space-between" }}>
          <span className="secao-titulo" style={{ flex: "none" }}>Folgas e bloqueios</span>
          <button className="botao botao-texto" style={{ flex: "none" }} onClick={() => setNovoBloq({ data: dataSP(), inteiro: true, de: "09:00", ate: "12:00", motivo: "" })}>{I.mais} Bloquear</button>
        </div>
        {bloqueios.length === 0 ? <p className="suave">Nenhum bloqueio. Use para férias, consultas ou dias de folga.</p> : bloqueios.map((b) => (
          <div key={b.id} className="item" style={{ cursor: "default" }}>
            <div className="item-corpo">
              <span className="item-titulo" style={{ textTransform: "capitalize" }}>{diaCurto(b.inicio)}</span>
              <span className="suave">{hora(b.inicio)} – {hora(b.fim)}{b.motivo ? ` · ${b.motivo}` : ""}</span>
            </div>
            <button className="botao botao-texto" style={{ flex: "none" }} onClick={async () => { await supabase().from("bloqueios").delete().eq("id", b.id); carregar(); }}>Remover</button>
          </div>
        ))}
      </div>

      <Folha aberta={!!novoBloq} aoFechar={() => setNovoBloq(null)}>
        {novoBloq && (
          <>
            <h2>Bloquear horário</h2>
            <div className="campo"><label>Dia</label><input type="date" min={dataSP()} value={novoBloq.data} onChange={(e) => setNovoBloq({ ...novoBloq, data: e.target.value })} /></div>
            <label className="interruptor"><span>Dia inteiro</span><input type="checkbox" checked={novoBloq.inteiro} onChange={(e) => setNovoBloq({ ...novoBloq, inteiro: e.target.checked })} /></label>
            {!novoBloq.inteiro && (
              <div className="linha">
                <input type="time" value={novoBloq.de} onChange={(e) => setNovoBloq({ ...novoBloq, de: e.target.value })} />
                <span style={{ flex: "none" }}>até</span>
                <input type="time" value={novoBloq.ate} onChange={(e) => setNovoBloq({ ...novoBloq, ate: e.target.value })} />
              </div>
            )}
            <div className="campo"><label>Motivo (só você vê)</label><input value={novoBloq.motivo} onChange={(e) => setNovoBloq({ ...novoBloq, motivo: e.target.value })} /></div>
            <button className="botao" onClick={adicionarBloqueio}>Bloquear</button>
          </>
        )}
      </Folha>
    </Casca>
  );
}
