"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca } from "@/components/UI";
import { IconeMarca } from "@/components/Icones";
import css from "@/components/Visual.module.css";
import { hora, quando } from "@/lib/formatos";

type Msg = { texto: string; created_at: string; autor_id: string; lida_em: string | null };
type Conversa = {
  id: string; ultima_mensagem_em: string;
  vizinho: { nome: string; foto_url: string | null; torre: string | null; apto: string | null } | null;
  prof: { perfil: { nome: string; foto_url: string | null } } | null;
  mensagens: Msg[];
};

export default function Mensagens() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { perfil } = useAuth();
  const [conversas, setConversas] = useState<Conversa[] | null>(null);

  useEffect(() => {
    supabase().from("conversas")
      .select("id, ultima_mensagem_em, vizinho:profiles!conversas_vizinho_id_fkey(nome, foto_url, torre, apto), prof:profissionais(perfil:profiles!profissionais_id_fkey(nome, foto_url)), mensagens(texto, created_at, autor_id, lida_em)")
      .order("ultima_mensagem_em", { ascending: false })
      .order("created_at", { referencedTable: "mensagens", ascending: false })
      .limit(30, { referencedTable: "mensagens" })
      .then(({ data }) => setConversas((data as unknown as Conversa[]) ?? []));
  }, []);

  const souProf = perfil?.tipo === "profissional";
  return (
    <Casca>
      <div className={css.tela}>
        <div className={css.barra}><span className={css.marca}><IconeMarca tamanho={26} /> Cerquita</span></div>
        <div className={`${css.topo} ${css.soTitulo}`}><h1>Mensagens</h1></div>
        {conversas === null ? <Carregando /> : conversas.length === 0 ? (
          <section className={`${css.grupo} ${css.vazio}`}>
            <strong>Nenhuma conversa ainda</strong>
            <p>{souProf ? "Quando um morador te escrever, a conversa aparece aqui." : "Abra o perfil de um profissional e toque em “Enviar mensagem”."}</p>
          </section>
        ) : (
          <ul className={`${css.grupo} ${css.conversas}`}>
            {conversas.map((c) => {
              const outro = souProf ? c.vizinho : c.prof?.perfil;
              const ultima = c.mensagens[0];
              const naoLidas = c.mensagens.filter((m) => m.autor_id !== perfil?.id && !m.lida_em).length;
              return (
                <li key={c.id}>
                  <Link href={`/mensagens/${c.id}`}>
                    <Avatar nome={outro?.nome} foto={outro?.foto_url} tamanho={52} />
                    <div className={`${css.conversa} ${naoLidas ? css.naoLida : ""}`}>
                      <strong>{outro?.nome ?? "Morador"}</strong>
                      {ultima ? <time dateTime={ultima.created_at}>{quando(ultima.created_at) === "Hoje" ? hora(ultima.created_at) : quando(ultima.created_at)}</time> : <span />}
                      {souProf && c.vizinho?.torre && <span className={css.casa}>Torre {c.vizinho.torre}, apto {c.vizinho.apto}</span>}
                      <p>{ultima ? (ultima.autor_id === perfil?.id ? "Você: " : "") + ultima.texto : "Sem mensagens"}</p>
                      {naoLidas > 0 && <span className={css.contador} aria-label={naoLidas === 1 ? "1 não lida" : `${naoLidas} não lidas`}>{naoLidas}</span>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Casca>
  );
}
