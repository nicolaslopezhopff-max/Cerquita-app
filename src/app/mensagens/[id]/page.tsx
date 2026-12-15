"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando } from "@/components/UI";
import { IconeVoltar } from "@/components/Icones";
import { hora, quando } from "@/lib/formatos";

type Msg = { id: string; texto: string; created_at: string; autor_id: string; lida_em: string | null };
type Conversa = {
  id: string; profissional_id: string;
  vizinho: { nome: string; foto_url: string | null; torre: string | null; apto: string | null } | null;
  prof: { perfil: { nome: string; foto_url: string | null } } | null;
};

export default function Chat() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const { perfil } = useAuth();
  const router = useRouter();
  const [conversa, setConversa] = useState<Conversa | null | undefined>(undefined);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const fim = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async () => {
    const sb = supabase();
    const { data } = await sb.from("mensagens").select("*").eq("conversa_id", id).order("created_at").limit(500);
    setMsgs((data as Msg[]) ?? []);
    await sb.rpc("marcar_lidas", { p_conversa: id }); // o cliente do Supabase só executa com await
    await sb.from("notificacoes").update({ lida: true }).eq("chave", `conversa:${id}`).eq("lida", false);
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    sb.from("conversas")
      .select("id, profissional_id, vizinho:profiles!conversas_vizinho_id_fkey(nome, foto_url, torre, apto), prof:profissionais(perfil:profiles!profissionais_id_fkey(nome, foto_url))")
      .eq("id", id).maybeSingle()
      .then(({ data }) => setConversa((data as unknown as Conversa) ?? null));
    carregar();
    // Tempo real, com uma checagem periódica de reserva caso a conexão caia
    const canal = sb.channel(`chat-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "mensagens", filter: `conversa_id=eq.${id}` }, () => carregar())
      .subscribe();
    const intervalo = setInterval(carregar, 15000);
    return () => { sb.removeChannel(canal); clearInterval(intervalo); };
  }, [id, carregar]);

  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || !perfil) return;
    setTexto(""); setErro("");
    const { error } = await supabase().from("mensagens").insert({ conversa_id: id, autor_id: perfil.id, texto: t });
    if (error) { setErro(mensagemErro(error)); setTexto(t); return; }
    carregar();
  }

  if (conversa === undefined) return <div className="tela"><Carregando /></div>;
  if (conversa === null) return <div className="tela"><p>Conversa não encontrada.</p></div>;

  const souProf = perfil?.tipo === "profissional";
  const outro = souProf ? conversa.vizinho : conversa.prof?.perfil;

  return (
    <div className="chat">
      <div className="chat-topo">
        <button className="voltar" style={{ width: 36, height: 36, border: "none", background: "none", cursor: "pointer" }} onClick={() => router.push("/mensagens")} aria-label="Voltar"><IconeVoltar /></button>
        <Avatar nome={outro?.nome} foto={outro?.foto_url} tamanho={40} />
        <div className="item-corpo">
          {souProf ? <strong>{outro?.nome}</strong> : <Link href={`/p/${conversa.profissional_id}`} style={{ color: "var(--texto)" }}>{outro?.nome}</Link>}
          {souProf && conversa.vizinho?.torre && <span className="suave">Torre {conversa.vizinho.torre} · Apto {conversa.vizinho.apto}</span>}
        </div>
      </div>
      <div className="chat-msgs">
        {msgs.length === 0 && <p className="suave centro" style={{ marginTop: 40 }}>Escreva a primeira mensagem. Combine tudo por aqui, sem precisar passar seu número.</p>}
        {msgs.map((m, i) => {
          const novoDia = i === 0 || quando(msgs[i - 1].created_at) !== quando(m.created_at);
          return (
            <div key={m.id} style={{ display: "contents" }}>
              {novoDia && <p className="suave centro" style={{ fontSize: 12, margin: "8px 0" }}>{quando(m.created_at)}</p>}
              <div className={"balao" + (m.autor_id === perfil?.id ? " meu" : "")}>
                {m.texto}
                <small>{hora(m.created_at)}{m.autor_id === perfil?.id && m.lida_em ? " · lida" : ""}</small>
              </div>
            </div>
          );
        })}
        <div ref={fim} />
      </div>
      {erro && <div className="aviso aviso-erro" style={{ margin: "0 12px" }}>{erro}</div>}
      <form className="chat-envio" onSubmit={enviar}>
        <input placeholder="Mensagem" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} />
        <button className="botao" disabled={!texto.trim()}>Enviar</button>
      </form>
    </div>
  );
}
