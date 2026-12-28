"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { plural, tempoResposta, useEstatisticas } from "@/lib/estatisticas";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Folha, I } from "@/components/UI";
import { IconeVoltar } from "@/components/Icones";
import css from "@/components/Telas.module.css";
import { dataCurta, dinheiro, hora, quando as quandoTxt } from "@/lib/formatos";

type Pedido = {
  id: string; titulo: string; descricao: string | null; quando: string | null; foto_url: string | null; status: string;
  created_at: string; expira_em: string; categoria: { nome: string; slug: string } | null;
};
type Proposta = {
  id: string; valor: number | null; mensagem: string; quando: string | null; status: string; created_at: string; profissional_id: string;
  prof: { id: string; nota_media: number; n_avaliacoes: number; perfil: { nome: string; foto_url: string | null } } | null;
};

export default function PedidoOrcamento() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const { perfil } = useAuth();
  const router = useRouter();
  const [pedido, setPedido] = useState<Pedido | null | undefined>(undefined);
  const [propostas, setPropostas] = useState<Proposta[]>([]);
  const [aceitar, setAceitar] = useState<Proposta | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const est = useEstatisticas(propostas.map((p) => p.profissional_id));

  const carregar = useCallback(async () => {
    const sb = supabase();
    const [p, pr] = await Promise.all([
      sb.from("pedidos").select("id, titulo, descricao, quando, foto_url, status, created_at, expira_em, categoria:categorias(nome, slug)").eq("id", id).maybeSingle(),
      sb.from("propostas").select("*, prof:profissionais(id, nota_media, n_avaliacoes, perfil:profiles!profissionais_id_fkey(nome, foto_url))").eq("pedido_id", id).order("created_at"),
    ]);
    setPedido((p.data as unknown as Pedido) ?? null);
    setPropostas((pr.data as unknown as Proposta[]) ?? []);
  }, [id]);

  useEffect(() => {
    if (perfil?.tipo === "profissional") { router.replace("/orcamentos"); return; }
    if (new URLSearchParams(window.location.search).get("novo")) {
      setMsg({ tipo: "ok", texto: "Pedido enviado! Avisamos os profissionais. Você recebe um aviso a cada proposta." });
    }
    carregar();
    const sb = supabase();
    const canal = sb.channel("propostas-" + id)
      .on("postgres_changes", { event: "*", schema: "public", table: "propostas", filter: `pedido_id=eq.${id}` }, () => carregar())
      .subscribe();
    return () => { sb.removeChannel(canal); };
  }, [id, carregar, perfil?.tipo, router]);

  async function confirmarAceite() {
    if (!aceitar) return;
    const { data, error } = await supabase().rpc("aceitar_proposta", { p_proposta: aceitar.id });
    setAceitar(null);
    if (error) { window.scrollTo(0, 0); setMsg({ tipo: "erro", texto: mensagemErro(error) }); return; }
    router.push(`/mensagens/${data}`);
  }

  async function cancelarPedido() {
    const { error } = await supabase().rpc("cancelar_pedido", { p_pedido: id });
    setCancelar(false);
    window.scrollTo(0, 0);
    if (error) setMsg({ tipo: "erro", texto: mensagemErro(error) });
    else { setMsg({ tipo: "ok", texto: "Pedido cancelado." }); carregar(); }
  }

  const barra = (
    <div className={css.barraPerfil}>
      <button aria-label="Voltar" onClick={() => router.push("/reservas?aba=orcamentos")}><IconeVoltar tamanho={26} /></button>
      <h1>Orçamento</h1>
    </div>
  );

  if (pedido === undefined) return <Casca><div className={css.tela}>{barra}<Carregando /></div></Casca>;
  if (pedido === null) return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <section className={`${css.bloco} ${css.vazio}`}><strong>Pedido não encontrado</strong></section>
      </div>
    </Casca>
  );

  const expirado = pedido.status === "aberto" && new Date(pedido.expira_em).getTime() < Date.now();
  const aberto = pedido.status === "aberto" && !expirado;

  return (
    <Casca>
      <div className={css.tela}>
        {barra}
        {msg && <div className={`aviso ${msg.tipo === "ok" ? "aviso-ok" : "aviso-erro"} ${css.recado}`} role="status">{msg.texto}</div>}

        <section className={`${css.bloco} ${css.reserva} ${css.anuncio}`}>
          <div className={css.situacao}>
            <strong className={aberto ? css.amarela : pedido.status === "contratado" ? css.verde : undefined}>
              {aberto ? "Recebendo propostas" : expirado ? "Expirado" : pedido.status === "contratado" ? "Contratado" : "Cancelado"}
            </strong>
            {pedido.categoria && <span>{pedido.categoria.nome}</span>}
          </div>
          <h2>{pedido.titulo}</h2>
          {pedido.descricao && <p className={css.bio}>{pedido.descricao}</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {pedido.foto_url && <img src={pedido.foto_url} alt="Foto do pedido" className={css.fotoPedido} />}
          {pedido.quando && <p>Para quando: {pedido.quando}</p>}
          <p>Pedido em {dataCurta(pedido.created_at)}{aberto && `, aberto até ${quandoTxt(pedido.expira_em).toLowerCase()} às ${hora(pedido.expira_em)}`}</p>
        </section>

        {propostas.length === 0 ? (
          <section className={`${css.bloco} ${css.vazio}`}>
            <strong>{aberto ? "Esperando propostas" : "Nenhuma proposta"}</strong>
            {aberto && <p>Os profissionais já foram avisados. Você recebe um aviso a cada proposta nova.</p>}
          </section>
        ) : <h2 className={css.tituloSolto}>{plural(propostas.length, "proposta", "propostas")}</h2>}

        {propostas.map((p) => {
          const e = est[p.profissional_id];
          const resposta = tempoResposta(e?.resposta_min);
          return (
            <section key={p.id} className={`${css.bloco} ${css.reserva} ${p.status === "recusada" ? css.apagada : ""}`}>
              {p.status === "aceita" && <strong className={`${css.estado} ${css.verde}`}>Você escolheu esta proposta</strong>}
              <div className={css.pedido}>
                <Avatar nome={p.prof?.perfil.nome} foto={p.prof?.perfil.foto_url} tamanho={56} />
                <div>
                  <h2>{p.prof?.perfil.nome}</h2>
                  <div className={css.nota}>
                    {p.prof?.n_avaliacoes
                      ? <span>★ {Number(p.prof.nota_media).toFixed(1).replace(".", ",")} <small>({plural(p.prof.n_avaliacoes, "avaliação", "avaliações")})</small></span>
                      : <small>Novo no Cerquita</small>}
                    {e?.destaque && <strong>Destaque</strong>}
                  </div>
                </div>
                <div className={css.preco}><strong>{p.valor != null ? dinheiro(p.valor) : "A combinar"}</strong></div>
              </div>
              <p className={css.bio}>{p.mensagem}</p>
              <ul className={css.fatos}>
                {p.quando && <li>{I.calendario}<span>Disponibilidade: {p.quando}</span></li>}
                {!!e?.vizinhos_do_condominio && <li>{I.pessoa}<span>{plural(e.vizinhos_do_condominio, "vizinho daqui já contratou", "vizinhos daqui já contrataram")}</span></li>}
                {resposta && <li>{I.relogio}<span>{resposta}</span></li>}
              </ul>
              <div className={css.acoes}>
                {aberto && p.status === "enviada" && <button className={css.botao} onClick={() => setAceitar(p)}>Aceitar</button>}
                <Link href={`/p/${p.profissional_id}`} className={css.botaoContorno}>Ver perfil</Link>
              </div>
            </section>
          );
        })}

        {aberto && <button className={css.denunciar} onClick={() => setCancelar(true)}>Cancelar pedido</button>}

        <Folha aberta={!!aceitar} aoFechar={() => setAceitar(null)}>
          {aceitar && (
            <>
              <h2>Aceitar a proposta de {aceitar.prof?.perfil.nome.split(" ")[0]}?</h2>
              <p className={css.data}>Abrimos uma conversa para vocês combinarem dia e detalhes. As outras propostas são recusadas automaticamente e os profissionais são avisados.</p>
              <div className={css.folhaBotoes}>
                <button className={css.botao} onClick={confirmarAceite}>Aceitar e conversar</button>
                <button className={css.botaoContorno} onClick={() => setAceitar(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
        <Folha aberta={cancelar} aoFechar={() => setCancelar(false)}>
          <h2>Cancelar este pedido?</h2>
          <p className={css.data}>Os profissionais deixam de ver o pedido.</p>
          <div className={css.folhaBotoes}>
            <button className={`${css.botao} ${css.perigoCheio}`} onClick={cancelarPedido}>Sim, cancelar</button>
            <button className={css.botaoContorno} onClick={() => setCancelar(false)}>Voltar</button>
          </div>
        </Folha>
      </div>
    </Casca>
  );
}
