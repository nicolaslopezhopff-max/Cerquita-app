"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { estadoPush, ligarPush, type EstadoPush } from "@/lib/push";
import { useAuth } from "@/components/Auth";

const sino = (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
);

/** Sino com o número de avisos não lidos (atualiza em tempo real) */
export function Sino({ claro }: { claro?: boolean }) {
  const { perfil } = useAuth();
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!perfil) return;
    const sb = supabase();
    const contar = () => sb.from("notificacoes").select("id", { count: "exact", head: true }).eq("usuario_id", perfil.id).eq("lida", false)
      .then(({ count }) => setN(count ?? 0));
    contar();
    const canal = sb.channel("sino-" + perfil.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "notificacoes", filter: `usuario_id=eq.${perfil.id}` }, () => contar())
      .subscribe();
    const foco = () => contar();
    window.addEventListener("focus", foco);
    return () => { sb.removeChannel(canal); window.removeEventListener("focus", foco); };
  }, [perfil]);

  return (
    <Link href="/avisos" className={"sino" + (claro ? " sino-claro" : "")} aria-label={n ? `${n} avisos novos` : "Avisos"}>
      {sino}
      {n > 0 && <span className="sino-numero">{n > 9 ? "9+" : n}</span>}
    </Link>
  );
}

const CHAVE_DISPENSA = "cerquita_push_dispensado";

/** Cartão para ligar as notificações neste aparelho (some quando já estão ligadas ou ainda não foram ativadas no admin).
 *  `compacto`: só aparece quando dá para ligar e pode ser dispensado por 14 dias. */
export function AtivarAvisos({ compacto }: { compacto?: boolean }) {
  const { perfil } = useAuth();
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [dispensado, setDispensado] = useState(false);

  useEffect(() => {
    estadoPush().then(setEstado).catch(() => setEstado("indisponivel"));
    if (compacto) {
      try { setDispensado(Date.now() - Number(localStorage.getItem(CHAVE_DISPENSA) ?? 0) < 14 * 86400_000); } catch { /* ignora */ }
    }
  }, [compacto]);

  if (!perfil || estado === null || estado === "ligado" || estado === "nao-configurado") return null;
  if (compacto && (dispensado || (estado !== "desligado" && estado !== "precisa-instalar"))) return null;

  const profissional = perfil.tipo === "profissional";
  return (
    <div className="cartao pilha aviso-push" id="avisos">
      <div className="linha" style={{ alignItems: "flex-start" }}>
        <span className="aviso-push-icone">{sino}</span>
        <div className="pilha" style={{ gap: 4 }}>
          <strong>Ative os avisos no celular</strong>
          <span className="suave">
            {profissional
              ? "Saiba na hora quando chegar uma reserva, uma encomenda, um pedido de orçamento ou uma mensagem. Quem responde rápido ganha mais clientes."
              : "Saiba na hora quando sua reserva for confirmada, quando chegar uma proposta e quando abrir um horário."}
          </span>
        </div>
      </div>
      {estado === "precisa-instalar" && (
        <div className="aviso aviso-info">
          No iPhone: toque em <strong>Compartilhar</strong> (o quadrado com a seta) → <strong>Adicionar à Tela de Início</strong>. Depois abra o Cerquita pelo ícone novo e ative aqui.
        </div>
      )}
      {estado === "bloqueado" && (
        <div className="aviso aviso-info">Os avisos estão bloqueados neste navegador. Libere nas configurações do site (ícone de cadeado ao lado do endereço) e volte aqui.</div>
      )}
      {estado === "indisponivel" && <div className="aviso aviso-info">Este navegador não aceita notificações. Use o Chrome ou o Safari atualizados.</div>}
      {erro && <div className="aviso aviso-erro">{erro}</div>}
      {estado === "desligado" && (
        <button className="botao" disabled={ocupado} onClick={async () => {
          setErro(""); setOcupado(true);
          try { setEstado(await ligarPush()); } catch (e) { setErro(mensagemErro(e)); }
          setOcupado(false);
        }}>{ocupado ? "Ativando…" : "Ativar avisos"}</button>
      )}
      {compacto && (
        <button className="botao botao-texto" style={{ alignSelf: "center" }} onClick={() => {
          try { localStorage.setItem(CHAVE_DISPENSA, String(Date.now())); } catch { /* ignora */ }
          setDispensado(true);
        }}>Agora não</button>
      )}
    </div>
  );
}
