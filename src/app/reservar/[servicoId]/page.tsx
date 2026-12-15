"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Topo, Vazio } from "@/components/UI";
import { dataCurta, dataSP, diaLongo, diaSemana, dinheiro, duracao, hora, instante, somarDias } from "@/lib/formatos";
import { horariosLivres, type Ocupado } from "@/lib/horarios";
import type { Disponibilidade, Servico } from "@/lib/tipos";

const DIAS = 21;
const REPETICOES = [2, 3, 4, 5, 6, 8, 10, 12];
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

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

  if (info === undefined) return <Casca><Carregando /></Casca>;
  if (info === null) return <Casca><Topo titulo="Reservar" voltar /><Vazio titulo="Serviço não encontrado" /></Casca>;

  return (
    <Casca semNav>
      <Topo titulo={remarcar ? "Remarcar" : "Reservar"} voltar />
      <div className="item" style={{ cursor: "default" }}>
        <Avatar nome={info.prof.perfil.nome} foto={info.prof.perfil.foto_url} />
        <div className="item-corpo">
          <span className="item-titulo">{info.nome}</span>
          <span className="suave">com {info.prof.perfil.nome} · {duracao(info.duracao_min)}</span>
        </div>
        <span className="preco">{dinheiro(info.preco)}</span>
      </div>
      {info.prof.confirmacao_automatica && (
        <div className="aviso aviso-ok">⚡ <strong>Confirmação na hora:</strong> ao escolher o horário, a reserva já fica confirmada.</div>
      )}

      {ocupados === null ? <Carregando /> : disp.length === 0 ? (
        <Vazio titulo="Este profissional ainda não definiu horários" texto="Mande uma mensagem e combinem um horário." />
      ) : (
        <>
          <div className="secao">
            <span className="secao-titulo">Dia</span>
            <div className="rolagem-h">
              {dias.map((d) => {
                const dt = instante(d, "12:00");
                const trabalha = atende(d);
                const cheio = trabalha && livresPorDia[d].length === 0;
                return (
                  <button key={d} className={"dia" + (d === diaAtual ? " ativo" : "") + (cheio ? " lotado" : "")} disabled={!trabalha}
                    onClick={() => { setDia(d); setEscolhido(null); setEspera(null); }} aria-label={cheio ? "Dia lotado" : undefined}>
                    <small>{dt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" }).replace(".", "")}</small>
                    <strong>{dt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric" })}</strong>
                    <small>{cheio ? "lotado" : dt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", month: "short" }).replace(".", "")}</small>
                  </button>
                );
              })}
            </div>
          </div>

          {diaAtual && lotado && (
            <div className="cartao pilha">
              <strong>{maiuscula(diaLongo(instante(diaAtual, "12:00")))} está lotado</strong>
              <span className="suave">Quando alguém cancela, quem está na lista de espera é avisado na hora.</span>
              {espera?.dia === diaAtual
                ? <div className={"aviso " + (espera.ok ? "aviso-ok" : "aviso-erro")}>{espera.texto}</div>
                : <button className="botao botao-secundario" onClick={() => entrarNaEspera(diaAtual)}>Avise-me se abrir um horário</button>}
            </div>
          )}

          {!diaAtual && <Vazio titulo="Sem horários livres nas próximas 3 semanas" texto="Escolha um dia lotado acima para entrar na lista de espera, ou mande uma mensagem para o profissional." />}

          {diaAtual && !lotado && (
            <div className="secao">
              <span className="secao-titulo">Horário · {diaLongo(instante(diaAtual, "12:00"))}</span>
              <div className="horarios">
                {livresPorDia[diaAtual].map((t) => (
                  <button key={t.getTime()} className={"horario" + (escolhido?.getTime() === t.getTime() ? " ativo" : "")} onClick={() => setEscolhido(t)}>
                    {hora(t)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!remarcar && escolhido && (
            <div className="linha" style={{ alignItems: "flex-start" }}>
              <div className="campo">
                <label htmlFor="repetir">Repetir</label>
                <select id="repetir" value={intervalo} onChange={(e) => setIntervalo(Number(e.target.value))}>
                  <option value={0}>Não repetir</option>
                  <option value={7}>Toda semana</option>
                  <option value={14}>A cada 2 semanas</option>
                  <option value={28}>A cada 4 semanas</option>
                </select>
              </div>
              {intervalo > 0 && (
                <div className="campo">
                  <label htmlFor="vezes">Quantas vezes</label>
                  <select id="vezes" value={vezes} onChange={(e) => setVezes(Number(e.target.value))}>
                    {REPETICOES.map((n) => <option key={n} value={n}>{n} vezes</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
          {intervalo > 0 && escolhido && !remarcar && (
            <span className="ajuda suave">Cada data vira uma reserva separada: dá para cancelar ou remarcar uma sem mexer nas outras.</span>
          )}

          {!remarcar && escolhido && (
            <div className="campo">
              <label htmlFor="obs">Observações (opcional)</label>
              <textarea id="obs" rows={3} placeholder="Ex.: cor do esmalte, interfone com defeito…" value={obs} onChange={(e) => setObs(e.target.value)} />
            </div>
          )}
          {escolhido && (
            <div className="aviso aviso-info">
              O profissional vai até a <strong>torre {perfil?.torre}, apto {perfil?.apto}</strong>. O pagamento é combinado direto com ele.
              Cancelar com menos de 12 horas gera uma penalização.
            </div>
          )}
          {erro && <div className="aviso aviso-erro">{erro}</div>}
          {!lotado && diaAtual && (
            <button className="botao" disabled={!escolhido || enviando} onClick={confirmar}>
              {enviando ? "Enviando…" : escolhido
                ? `Confirmar ${diaLongo(escolhido).split(",")[0]} às ${hora(escolhido)}${intervalo ? ` (${vezes}x)` : ""}`
                : "Escolha um horário"}
            </button>
          )}
        </>
      )}
    </Casca>
  );
}
