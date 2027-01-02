"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, I } from "@/components/UI";
import { IconeVoltar } from "@/components/Icones";
import css from "@/components/Visual.module.css";
import { dataCurta, dataSP, diaLongo, diaSemana, duracao, FUSO, hora, instante, precoCurto, somarDias } from "@/lib/formatos";
import { horariosLivres, type Ocupado } from "@/lib/horarios";
import type { Disponibilidade, Servico } from "@/lib/tipos";

const DIAS = 21;
const REPETICOES = [2, 3, 4, 5, 6, 8, 10, 12];
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const PERIODOS: [string, number, number][] = [["Manhã", 0, 12], ["Tarde", 12, 18], ["Noite", 18, 24]];
const nomeMes = (d: string) => instante(d, "12:00").toLocaleDateString("pt-BR", { timeZone: FUSO, month: "long" });

type Info = Servico & { prof: { id: string; deslocamento_min: number; confirmacao_automatica: boolean; perfil: { nome: string; foto_url: string | null } } };

export default function Reservar() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { servicoId } = useParams<{ servicoId: string }>();
  const { perfil } = useAuth();
  const router = useRouter();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [disp, setDisp] = useState<Disponibilidade[]>([]);
  const [ocupados, setOcupados] = useState<Ocupado[] | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<Date | null>(null);
  const [obs, setObs] = useState("");
  const [intervalo, setIntervalo] = useState(0);
  const [vezes, setVezes] = useState(4);
  const [erro, setErro] = useState("");
  const [espera, setEspera] = useState<{ dia: string; texto: string; ok: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [remarcar, setRemarcar] = useState<string | null>(null);
  const hoje = dataSP();

  useEffect(() => {
    setRemarcar(new URLSearchParams(window.location.search).get("remarcar"));
  }, []);

  useEffect(() => {
    const sb = supabase();
    sb.from("servicos")
      .select("*, prof:profissionais(id, deslocamento_min, confirmacao_automatica, perfil:profiles!profissionais_id_fkey(nome, foto_url))")
      .eq("id", servicoId).maybeSingle()
      .then(async ({ data }) => {
        const s = data as unknown as Info | null;
        setInfo(s);
        if (!s) return;
        const [d, o] = await Promise.all([
          sb.from("disponibilidade").select("*").eq("profissional_id", s.profissional_id),
          sb.rpc("horarios_ocupados", {
            p_prof: s.profissional_id,
            p_desde: new Date().toISOString(),
            p_ate: instante(somarDias(hoje, DIAS + 1), "00:00").toISOString(),
          }),
        ]);
        setDisp((d.data as Disponibilidade[]) ?? []);
        setOcupados((o.data as Ocupado[]) ?? []);
      });
  }, [servicoId, hoje]);

  const livresPorDia = useMemo(() => {
    if (!info || ocupados === null) return {};
    const r: Record<string, Date[]> = {};
    for (let i = 0; i < DIAS; i++) {
      const d = somarDias(hoje, i);
      r[d] = horariosLivres({
        data: d, duracaoMin: info.duracao_min, disponibilidade: disp, ocupados,
        recintoId: perfil?.recinto_id ?? null, deslocamentoMin: info.prof.deslocamento_min,
      });
    }
    return r;
  }, [info, disp, ocupados, hoje, perfil?.recinto_id]);

  const dias = Object.keys(livresPorDia);
  // Dia em que o profissional atende (mesmo que esteja lotado: aí dá para entrar na lista de espera)
  const atende = (d: string) => disp.some((x) => x.dia_semana === diaSemana(d)) && !(d === hoje && livresPorDia[d]?.length === 0);
  const diaAtual = dia ?? dias.find((d) => livresPorDia[d].length > 0) ?? null;
  const lotado = diaAtual ? livresPorDia[diaAtual]?.length === 0 : false;

  async function entrarNaEspera(d: string) {
    if (!info || !perfil) return;
    const sb = supabase();
    // Quem já foi avisado antes pode voltar para a lista
    await sb.from("lista_espera").delete().eq("vizinho_id", perfil.id).eq("profissional_id", info.profissional_id).eq("data", d).not("avisado_em", "is", null);
    const { error } = await sb.from("lista_espera").insert({ vizinho_id: perfil.id, profissional_id: info.profissional_id, servico_id: info.id, data: d });
    const rotulo = diaLongo(instante(d, "12:00"));
    if (error && error.code === "23505") setEspera({ dia: d, ok: true, texto: `Você já está na lista de espera de ${rotulo}.` });
    else if (error) setEspera({ dia: d, ok: false, texto: mensagemErro(error) });
    else setEspera({ dia: d, ok: true, texto: `Pronto! Se abrir um horário em ${rotulo}, você recebe um aviso na hora.` });
  }

  async function confirmar() {
    if (!info || !perfil || !escolhido) return;
    setErro(""); setEnviando(true);
    const sb = supabase();
    const linha = (inicio: Date, grupo: string | null) => ({
      vizinho_id: perfil.id, profissional_id: info.profissional_id, servico_id: info.id,
      recinto_id: perfil.recinto_id, inicio: inicio.toISOString(),
      fim: new Date(inicio.getTime() + info.duracao_min * 60_000).toISOString(),
      preco: info.preco, observacoes: obs.trim() || null, grupo_recorrencia: grupo,
    });

    if (remarcar) {
      const { error } = await sb.rpc("remarcar_reserva", { p_id: remarcar, p_inicio: escolhido.toISOString() });
      setEnviando(false);
      if (error) { setErro(error.message.includes("sem_sobreposicao") ? "Esse horário acabou de ser reservado por outra pessoa. Escolha outro." : mensagemErro(error)); return; }
      router.replace(`/reservas?nova=1&conf=${info.prof.confirmacao_automatica ? 1 : 0}`);
      return;
    }

    const grupo = intervalo ? crypto.randomUUID() : null;
    const { data, error } = await sb.from("reservas").insert(linha(escolhido, grupo)).select("id, status").single();
    if (error) {
      setEnviando(false);
      setErro(error.message.includes("sem_sobreposicao") ? "Esse horário acabou de ser reservado por outra pessoa. Escolha outro." : mensagemErro(error));
      return;
    }
    // Repetição: cada data vira uma reserva própria; as que estiverem ocupadas ficam de fora
    const falhas: string[] = [];
    let criadas = 1;
    for (let i = 1; intervalo && i < vezes; i++) {
      const inicio = new Date(escolhido.getTime() + i * intervalo * 86400_000);
      const r = await sb.from("reservas").insert(linha(inicio, grupo));
      if (r.error) falhas.push(dataCurta(inicio).slice(0, 5)); else criadas++;
    }
    setEnviando(false);
    const q = new URLSearchParams({ nova: "1", conf: data.status === "confirmada" ? "1" : "0" });
    if (intervalo) { q.set("rec", String(criadas)); if (falhas.length) q.set("falhas", falhas.join(", ")); }
    router.replace(`/reservas?${q}`);
  }

  const barra = (
    <div className={`${css.barra} ${css.barraVoltar}`}>
      <button aria-label="Voltar" onClick={() => router.back()}><IconeVoltar tamanho={26} /></button>
      <h1>{remarcar ? "Remarcar" : "Reservar"}</h1>
    </div>
  );

  if (info === undefined) return <Casca semNav><div className={css.tela}>{barra}<Carregando /></div></Casca>;
  if (info === null) return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <section className={`${css.grupo} ${css.vazio}`}><strong>Serviço não encontrado</strong></section>
      </div>
    </Casca>
  );

  return (
    <Casca semNav>
      <div className={`${css.tela} ${css.comRodape}`}>
        {barra}

        <section className={css.grupo}>
          <div className={css.servico}>
            <Avatar nome={info.prof.perfil.nome} foto={info.prof.perfil.foto_url} tamanho={52} />
            <div>
              <h2>{info.nome}</h2>
              <p>com {info.prof.perfil.nome}, {duracao(info.duracao_min)}</p>
            </div>
            <strong>{precoCurto(info.preco)}</strong>
          </div>
          {info.prof.confirmacao_automatica && <p className={css.naHora}>{I.calendario} A reserva é confirmada na hora</p>}
        </section>

        {ocupados === null ? <Carregando /> : disp.length === 0 ? (
          <section className={`${css.grupo} ${css.vazio}`}>
            <strong>Este profissional ainda não definiu horários</strong>
            <p>Mande uma mensagem e combinem um horário.</p>
          </section>
        ) : (
          <>
            <section>
              <div className={css.titulo}><h2>{maiuscula([...new Set(dias.map(nomeMes))].join(" e "))}</h2></div>
              <div className={`${css.grupo} ${css.semana}`}>
                {SEMANA.map((s) => <span key={s} aria-hidden="true">{s}</span>)}
                {dias.map((d, i) => {
                  const dt = instante(d, "12:00");
                  const trabalha = atende(d);
                  const cheio = trabalha && livresPorDia[d].length === 0;
                  return (
                    <button key={d} className={cheio ? css.lotado : undefined} aria-pressed={d === diaAtual} disabled={!trabalha}
                      style={i === 0 ? { gridColumnStart: diaSemana(d) + 1 } : undefined}
                      onClick={() => { setDia(d); setEscolhido(null); setEspera(null); }} aria-label={diaLongo(dt) + (cheio ? ", lotado" : "")}>
                      {Number(d.slice(8))}
                    </button>
                  );
                })}
              </div>
              {dias.some((d) => atende(d) && livresPorDia[d].length === 0) && (
                <p className={css.nota}>Os dias tracejados estão lotados. Toque neles para entrar na lista de espera.</p>
              )}
            </section>

            {diaAtual && lotado && (
              <section className={`${css.grupo} ${css.vazio}`}>
                <strong>{maiuscula(diaLongo(instante(diaAtual, "12:00")))} está lotado</strong>
                <p>Quando alguém cancela, quem está na lista de espera é avisado na hora.</p>
                {espera?.dia === diaAtual
                  ? <div className={"aviso " + (espera.ok ? "aviso-ok" : "aviso-erro")} role="status">{espera.texto}</div>
                  : <button className={css.cheio} onClick={() => entrarNaEspera(diaAtual)}>Avise-me se abrir um horário</button>}
              </section>
            )}

            {!diaAtual && (
              <section className={`${css.grupo} ${css.vazio}`}>
                <strong>Sem horários livres nas próximas 3 semanas</strong>
                <p>Escolha um dia lotado acima para entrar na lista de espera, ou mande uma mensagem para o profissional.</p>
              </section>
            )}

            {diaAtual && !lotado && (
              <section>
                <div className={css.titulo}><h2>{maiuscula(diaLongo(instante(diaAtual, "12:00")))}</h2></div>
                {PERIODOS.map(([nome, de, ate]) => {
                  const horas = livresPorDia[diaAtual].filter((t) => { const h = Number(hora(t).slice(0, 2)); return h >= de && h < ate; });
                  return horas.length > 0 && (
                    <div key={nome}>
                      <h3 className={css.periodo}>{nome}</h3>
                      <div className={css.horas}>
                        {horas.map((t) => (
                          <button key={t.getTime()} aria-pressed={escolhido?.getTime() === t.getTime()} onClick={() => setEscolhido(t)}>{hora(t)}</button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {!remarcar && escolhido && (
              <section className={`${css.grupo} ${css.campos}`}>
                <div>
                  <label htmlFor="repetir">Repetir</label>
                  <select id="repetir" value={intervalo} onChange={(e) => setIntervalo(Number(e.target.value))}>
                    <option value={0}>Não repetir</option>
                    <option value={7}>Toda semana</option>
                    <option value={14}>A cada 2 semanas</option>
                    <option value={28}>A cada 4 semanas</option>
                  </select>
                </div>
                {intervalo > 0 && (
                  <div>
                    <label htmlFor="vezes">Quantas vezes</label>
                    <select id="vezes" value={vezes} onChange={(e) => setVezes(Number(e.target.value))}>
                      {REPETICOES.map((n) => <option key={n} value={n}>{n} vezes</option>)}
                    </select>
                  </div>
                )}
                {intervalo > 0 && <p>Cada data vira uma reserva separada: dá para cancelar ou remarcar uma sem mexer nas outras.</p>}
                <div>
                  <label htmlFor="obs">Observações (opcional)</label>
                  <textarea id="obs" rows={3} placeholder="Ex.: cor do esmalte, interfone com defeito…" value={obs} onChange={(e) => setObs(e.target.value)} />
                </div>
              </section>
            )}

            {escolhido && (
              <p className={css.nota}>
                O profissional vai até a <strong>torre {perfil?.torre}, apto {perfil?.apto}</strong>. O pagamento é combinado direto com ele.
                Cancelar com menos de 12 horas gera uma penalização.
              </p>
            )}

            {!lotado && diaAtual && (
              <div className={css.rodape}>
                {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
                <button className={css.cheio} disabled={!escolhido || enviando} onClick={confirmar}>
                  {enviando ? "Enviando…" : escolhido
                    ? `Confirmar ${SEMANA[diaSemana(dataSP(escolhido))]}, ${Number(dataSP(escolhido).slice(8))} às ${hora(escolhido)}${intervalo ? ` (${vezes}x)` : ""}`
                    : "Escolha um horário"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Casca>
  );
}
