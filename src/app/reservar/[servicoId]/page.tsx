"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Topo, Vazio } from "@/components/UI";
import { dataSP, diaLongo, dinheiro, duracao, hora, instante, somarDias } from "@/lib/formatos";
import { horariosLivres, type Ocupado } from "@/lib/horarios";
import type { Disponibilidade, Servico } from "@/lib/tipos";

const DIAS = 21;

type Info = Servico & { prof: { id: string; deslocamento_min: number; perfil: { nome: string; foto_url: string | null } } };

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
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [remarcar, setRemarcar] = useState<string | null>(null);
  const hoje = dataSP();

  useEffect(() => {
    setRemarcar(new URLSearchParams(window.location.search).get("remarcar"));
  }, []);

  useEffect(() => {
    const sb = supabase();
    sb.from("servicos")
      .select("*, prof:profissionais(id, deslocamento_min, perfil:profiles!profissionais_id_fkey(nome, foto_url))")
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

  // Ao remarcar, o horário antigo não deve bloquear o novo
  const ocupadosUteis = useMemo(() => ocupados ?? [], [ocupados]);

  const livresPorDia = useMemo(() => {
    if (!info || ocupados === null) return {};
    const r: Record<string, Date[]> = {};
    for (let i = 0; i < DIAS; i++) {
      const d = somarDias(hoje, i);
      r[d] = horariosLivres({
        data: d, duracaoMin: info.duracao_min, disponibilidade: disp, ocupados: ocupadosUteis,
        recintoId: perfil?.recinto_id ?? null, deslocamentoMin: info.prof.deslocamento_min,
      });
    }
    return r;
  }, [info, disp, ocupados, ocupadosUteis, hoje, perfil?.recinto_id]);

  const dias = Object.keys(livresPorDia);
  const diaAtual = dia ?? dias.find((d) => livresPorDia[d].length > 0) ?? null;

  async function confirmar() {
    if (!info || !perfil || !escolhido) return;
    setErro(""); setEnviando(true);
    const sb = supabase();
    const fim = new Date(escolhido.getTime() + info.duracao_min * 60_000);
    const { error } = remarcar
      ? await sb.rpc("remarcar_reserva", { p_id: remarcar, p_inicio: escolhido.toISOString() })
      : await sb.from("reservas").insert({
          vizinho_id: perfil.id, profissional_id: info.profissional_id, servico_id: info.id,
          recinto_id: perfil.recinto_id, inicio: escolhido.toISOString(), fim: fim.toISOString(),
          preco: info.preco, observacoes: obs.trim() || null,
        });
    setEnviando(false);
    if (error) {
      setErro(error.message.includes("sem_sobreposicao") ? "Esse horário acabou de ser reservado por outra pessoa. Escolha outro." : mensagemErro(error));
      return;
    }
    router.replace("/reservas?nova=1");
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

      {ocupados === null ? <Carregando /> : dias.every((d) => livresPorDia[d].length === 0) ? (
        <Vazio titulo="Sem horários livres nas próximas 3 semanas" texto="Mande uma mensagem para o profissional e combine um horário." />
      ) : (
        <>
          <div className="secao">
            <span className="secao-titulo">Dia</span>
            <div className="rolagem-h">
              {dias.map((d) => {
                const dt = instante(d, "12:00");
                return (
                  <button key={d} className={"dia" + (d === diaAtual ? " ativo" : "")} disabled={livresPorDia[d].length === 0}
                    onClick={() => { setDia(d); setEscolhido(null); }}>
                    <small>{dt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" }).replace(".", "")}</small>
                    <strong>{dt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric" })}</strong>
                    <small>{dt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", month: "short" }).replace(".", "")}</small>
                  </button>
                );
              })}
            </div>
          </div>
          {diaAtual && (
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
          {!remarcar && (
            <div className="campo">
              <label htmlFor="obs">Observações (opcional)</label>
              <textarea id="obs" rows={3} placeholder="Ex.: cor do esmalte, interfone com defeito…" value={obs} onChange={(e) => setObs(e.target.value)} />
            </div>
          )}
          <div className="aviso aviso-info">
            O profissional vai até a <strong>torre {perfil?.torre}, apto {perfil?.apto}</strong>. O pagamento é combinado direto com ele.
            Cancelar com menos de 12 horas gera uma penalização.
          </div>
          {erro && <div className="aviso aviso-erro">{erro}</div>}
          <button className="botao" disabled={!escolhido || enviando} onClick={confirmar}>
            {enviando ? "Enviando…" : escolhido ? `Confirmar ${diaLongo(escolhido).split(",")[0]} às ${hora(escolhido)}` : "Escolha um horário"}
          </button>
        </>
      )}
    </Casca>
  );
}
