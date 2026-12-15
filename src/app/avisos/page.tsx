"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { Guarda } from "@/components/Guarda";
import { AtivarAvisos } from "@/components/Avisos";
import { Carregando, Casca, Topo, Vazio } from "@/components/UI";
import { hora, quando } from "@/lib/formatos";

type Aviso = { id: string; tipo: string; titulo: string; corpo: string | null; link: string | null; lida: boolean; created_at: string };

const ICONE: Record<string, string> = {
  reserva_nova: "📅", reserva_confirmada: "✅", reserva_recusada: "↩️", reserva_cancelada: "✖️", avaliar: "⭐", avaliacao: "⭐",
  penalizacao: "⚠️", lista_espera: "⏰", encomenda_nova: "🎂", encomenda: "🎂", mensagem: "💬",
  orcamento: "🧰", proposta: "📝", proposta_aceita: "🎉", proposta_recusada: "📝", lembrete: "🔔", retorno: "🔁",
};

export default function Avisos() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const [avisos, setAvisos] = useState<Aviso[] | null>(null);

  useEffect(() => {
    const sb = supabase();
    sb.from("notificacoes").select("*").order("created_at", { ascending: false }).limit(80).then(async ({ data }) => {
      setAvisos((data as Aviso[]) ?? []);
      // Ao abrir a tela, tudo conta como lido
      await sb.from("notificacoes").update({ lida: true }).eq("lida", false);
    });
  }, []);

  return (
    <Casca>
      <Topo titulo="Avisos" voltar />
      <AtivarAvisos />
      {avisos === null ? <Carregando /> : avisos.length === 0 ? (
        <Vazio titulo="Nenhum aviso por enquanto" texto="Confirmações, mensagens, propostas e lembretes aparecem aqui." />
      ) : (
        <div className="lista">
          {avisos.map((a) => {
            const conteudo = (
              <>
                <span className="aviso-icone">{ICONE[a.tipo] ?? "🔔"}</span>
                <div className="item-corpo">
                  <span className="item-titulo">{a.titulo}</span>
                  {a.corpo && <span className="suave">{a.corpo}</span>}
                  <span className="suave" style={{ fontSize: 12 }}>{quando(a.created_at)} às {hora(a.created_at)}</span>
                </div>
                {!a.lida && <span className="ponto-novo" aria-label="Novo" />}
              </>
            );
            return a.link
              ? <Link key={a.id} href={a.link} className="item">{conteudo}</Link>
              : <div key={a.id} className="item" style={{ cursor: "default" }}>{conteudo}</div>;
          })}
        </div>
      )}
    </Casca>
  );
}
