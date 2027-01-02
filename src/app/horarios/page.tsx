"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Carregando, Casca, Folha, I } from "@/components/UI";
import { IconeMarca } from "@/components/Icones";
import { Recado, type Msg } from "@/components/Recado";
import css from "@/components/Visual.module.css";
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
  const [msg, setMsg] = useState<Msg>(null);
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

  const barra = (
    <>
      <div className={css.barra}><div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div></div>
      <header className={`${css.topo} ${css.soTitulo}`}><h1>Horários</h1></header>
    </>
  );
  if (!semana) return <Casca><div className={css.tela}>{barra}<Carregando /></div></Casca>;

  return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <Recado msg={msg} setMsg={setMsg} />

        <div className={css.titulo}><h2>Quando você atende</h2></div>
        <ul className={css.grupo}>
            {ORDEM.map((d) => (
              <li key={d} className={css.diaSemana}>
                <label className={css.chave}>
                  {DIAS_SEMANA[d]}
                  <input type="checkbox" checked={semana[d].length > 0}
                    onChange={(e) => setSemana({ ...semana, [d]: e.target.checked ? [{ inicio: "09:00", fim: "18:00" }] : [] })} />
                </label>
                {semana[d].map((f, i) => (
                  <div key={i} className={css.faixa}>
                    <input type="time" aria-label={`${DIAS_SEMANA[d]}, início`} value={f.inicio} onChange={(e) => mudar(d, i, "inicio", e.target.value)} />
                    até
                    <input type="time" aria-label={`${DIAS_SEMANA[d]}, fim`} value={f.fim} onChange={(e) => mudar(d, i, "fim", e.target.value)} />
                    <button aria-label="Remover período" onClick={() => setSemana({ ...semana, [d]: semana[d].filter((_, j) => j !== i) })}>{I.fechar}</button>
                  </div>
                ))}
                {semana[d].length > 0 && (
                  <button className={css.outro} onClick={() => setSemana({ ...semana, [d]: [...semana[d], { inicio: "14:00", fim: "18:00" }] })}>Adicionar outro período</button>
                )}
              </li>
            ))}
        </ul>
        <p className={css.nota}>Os moradores só veem horários livres dentro destes períodos.</p>

        <section className={`${css.grupo} ${css.campos}`}>
          <div>
            <label htmlFor="deslocamento">Tempo de deslocamento entre condomínios</label>
            <select id="deslocamento" value={deslocamento} onChange={(e) => setDeslocamento(Number(e.target.value))}>
              {[0, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
            <p>Deixamos esse intervalo livre entre atendimentos em condomínios diferentes.</p>
          </div>
          <button className={css.cheio} disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar horários"}</button>
        </section>

        <section>
          <div className={css.titulo}>
            <h2>Folgas e bloqueios</h2>
            <button onClick={() => setNovoBloq({ data: dataSP(), inteiro: true, de: "09:00", ate: "12:00", motivo: "" })}>Bloquear</button>
          </div>
          {bloqueios.length === 0 ? <div className={`${css.grupo} ${css.vazio}`}><strong>Nenhum bloqueio</strong><p>Use para férias, consultas ou dias de folga.</p></div> : (
            <ul className={css.grupo}>
              {bloqueios.map((b) => {
                const dia = diaCurto(b.inicio), inteiro = hora(b.inicio) === "00:00" && hora(b.fim) === "23:59";
                return (
                  <li key={b.id} className={css.oferta}>
                    <div>
                      <h3>{dia.charAt(0).toUpperCase() + dia.slice(1)}</h3>
                      <p>{inteiro ? "Dia inteiro" : `${hora(b.inicio)} às ${hora(b.fim)}`}</p>
                      {b.motivo && <p>{b.motivo}</p>}
                    </div>
                    <button className={css.acao} onClick={async () => { await supabase().from("bloqueios").delete().eq("id", b.id); carregar(); }}>Remover</button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <Folha aberta={!!novoBloq} aoFechar={() => setNovoBloq(null)}>
          {novoBloq && (
            <>
              <h2>Bloquear horário</h2>
              <div><label htmlFor="b-dia">Dia</label><input id="b-dia" type="date" min={dataSP()} value={novoBloq.data} onChange={(e) => setNovoBloq({ ...novoBloq, data: e.target.value })} /></div>
              <div className={css.grupo}><label className={css.chave}>Dia inteiro<input type="checkbox" checked={novoBloq.inteiro} onChange={(e) => setNovoBloq({ ...novoBloq, inteiro: e.target.checked })} /></label></div>
              {!novoBloq.inteiro && (
                <div className={css.faixa}>
                  <input type="time" aria-label="Início" value={novoBloq.de} onChange={(e) => setNovoBloq({ ...novoBloq, de: e.target.value })} />
                  até
                  <input type="time" aria-label="Fim" value={novoBloq.ate} onChange={(e) => setNovoBloq({ ...novoBloq, ate: e.target.value })} />
                </div>
              )}
              <div><label htmlFor="b-motivo">Motivo (só você vê)</label><input id="b-motivo" value={novoBloq.motivo} onChange={(e) => setNovoBloq({ ...novoBloq, motivo: e.target.value })} /></div>
              <div className={css.botoes}>
                <button className={css.cheio} onClick={adicionarBloqueio}>Bloquear</button>
                <button className={css.claro} onClick={() => setNovoBloq(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
      </div>
    </Casca>
  );
}
