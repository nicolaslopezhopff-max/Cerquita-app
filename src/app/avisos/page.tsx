"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Guarda } from "@/components/Guarda";
import { AtivarAvisos } from "@/components/Avisos";
import { Carregando, Casca, I } from "@/components/UI";
import { estilo } from "@/components/Categorias";
import { IconeVoltar } from "@/components/Icones";
import css from "@/components/Visual.module.css";
import { hora, quando } from "@/lib/formatos";

type Aviso = { id: string; tipo: string; titulo: string; corpo: string | null; link: string | null; lida: boolean; created_at: string };

const bolo = estilo("doces").icone;
const ICONE: Record<string, React.ReactNode> = {
  reserva_nova: I.calendario, reserva_confirmada: I.calendario, reserva_recusada: I.calendario, reserva_cancelada: I.calendario, retorno: I.calendario,
  avaliar: I.estrela, avaliacao: I.estrela, penalizacao: I.alerta, lista_espera: I.relogio, encomenda_nova: bolo, encomenda: bolo, mensagem: I.chat,
  orcamento: I.lista, proposta: I.lista, proposta_aceita: I.lista, proposta_recusada: I.lista,
};

export default function Avisos() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const router = useRouter();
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
      <div className={css.tela}>
        <div className={`${css.barra} ${css.barraVoltar}`}>
          <button aria-label="Voltar" onClick={() => router.back()}><IconeVoltar tamanho={26} /></button>
          <h1>Avisos</h1>
        </div>
        <AtivarAvisos />
        {avisos === null ? <Carregando /> : avisos.length === 0 ? (
          <section className={`${css.grupo} ${css.vazio}`}>
            <strong>Nenhum aviso por enquanto</strong>
            <p>Confirmações, mensagens, propostas e lembretes aparecem aqui.</p>
          </section>
        ) : (
          <ul className={`${css.grupo} ${css.avisos}`}>
            {avisos.map((a) => {
              const classe = `${css.aviso} ${a.lida ? "" : css.novo}`;
              const conteudo = (
                <>
                  {ICONE[a.tipo] ?? I.sino}
                  <div>
                    <strong>{a.titulo}</strong>
                    {a.corpo && <p>{a.corpo}</p>}
                    <time dateTime={a.created_at}>{quando(a.created_at)} às {hora(a.created_at)}</time>
                  </div>
                  {!a.lida && <span className={css.ponto} role="img" aria-label="Novo" />}
                </>
              );
              return <li key={a.id}>{a.link ? <Link href={a.link} className={classe}>{conteudo}</Link> : <div className={classe}>{conteudo}</div>}</li>;
            })}
          </ul>
        )}
      </div>
    </Casca>
  );
}
