"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Topo, Vazio } from "@/components/UI";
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
      <Topo titulo="Mensagens" />
      {conversas === null ? <Carregando /> : conversas.length === 0 ? (
        <Vazio titulo="Nenhuma conversa ainda" texto={souProf ? "Quando um morador te escrever, a conversa aparece aqui." : "Abra o perfil de um profissional e toque em “Enviar mensagem”."} />
      ) : (
        <div className="lista">
          {conversas.map((c) => {
            const outro = souProf ? c.vizinho : c.prof?.perfil;
            const ultima = c.mensagens[0];
            const naoLidas = c.mensagens.filter((m) => m.autor_id !== perfil?.id && !m.lida_em).length;
            return (
              <Link key={c.id} href={`/mensagens/${c.id}`} className="item">
                <Avatar nome={outro?.nome} foto={outro?.foto_url} />
                <div className="item-corpo">
                  <span className="item-titulo cortar">{outro?.nome ?? "Morador"}{souProf && c.vizinho?.torre && <span className="suave" style={{ fontWeight: 500 }}> · T{c.vizinho.torre} {c.vizinho.apto}</span>}</span>
                  <span className={"cortar " + (naoLidas ? "" : "suave")} style={naoLidas ? { fontWeight: 700 } : undefined}>
                    {ultima ? (ultima.autor_id === perfil?.id ? "Você: " : "") + ultima.texto : "Sem mensagens"}
                  </span>
                </div>
                <div className="centro" style={{ flex: "none" }}>
                  {ultima && <span className="suave" style={{ fontSize: 12 }}>{quando(ultima.created_at) === "Hoje" ? hora(ultima.created_at) : quando(ultima.created_at)}</span>}
                  {naoLidas > 0 && <div><span className="etiqueta terracota">{naoLidas}</span></div>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </Casca>
  );
}
