"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { compartilhar, linkWhatsApp, urlAbsoluta } from "@/lib/compartilhar";
import { useEstatisticas } from "@/lib/estatisticas";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Estrelas, Folha, I, Topo, Vazio } from "@/components/UI";
import { ProvaSocial, Selos } from "@/components/Selos";
import { dataCurta, dinheiro, duracao } from "@/lib/formatos";
import type { Produto, Servico } from "@/lib/tipos";
import { EtiquetaCategoria } from "@/components/Categorias";

type Detalhe = {
  id: string; bio: string | null; nota_media: number; n_avaliacoes: number;
  confirmacao_automatica: boolean; formas_pagamento: string[]; experiencia_anos: number | null;
  perfil: { nome: string; foto_url: string | null };
  categoria: { nome: string; slug: string } | null;
};
type Avaliacao = { id: string; nota: number; comentario: string | null; created_at: string; autor: string; resposta: string | null; respondida_em: string | null };

export default function PaginaProfissional() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const { perfil } = useAuth();
  const router = useRouter();
  const [prof, setProf] = useState<Detalhe | null | undefined>(undefined);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [fotos, setFotos] = useState<string[]>([]);
  const [avaliacoes, setAvaliacoes] = useState<Avaliacao[]>([]);
  const [favorito, setFavorito] = useState(false);
  const [denuncia, setDenuncia] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [resposta, setResposta] = useState<{ a: Avaliacao; texto: string } | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const vizinho = perfil?.tipo === "vizinho";
  const souEu = perfil?.id === id;
  const est = useEstatisticas([id])[id];

  const carregarAvaliacoes = useCallback(() => {
    supabase().rpc("avaliacoes_publicas", { p_prof: id }).then(({ data }) => setAvaliacoes((data as Avaliacao[]) ?? []));
  }, [id]);

  useEffect(() => {
    const sb = supabase();
    sb.from("profissionais")
      .select("id, bio, nota_media, n_avaliacoes, confirmacao_automatica, formas_pagamento, experiencia_anos, perfil:profiles!profissionais_id_fkey(nome, foto_url), categoria:categorias(nome, slug)")
      .eq("id", id).maybeSingle()
      .then(({ data }) => setProf((data as unknown as Detalhe) ?? null));
    sb.from("servicos").select("*").eq("profissional_id", id).eq("ativo", true).order("preco")
      .then(({ data }) => setServicos((data as Servico[]) ?? []));
    sb.from("produtos_encomenda").select("*").eq("profissional_id", id).eq("ativo", true).order("preco_base")
      .then(({ data }) => setProdutos((data as Produto[]) ?? []));
    sb.from("fotos_profissional").select("url").eq("profissional_id", id).order("ordem")
      .then(({ data }) => setFotos((data ?? []).map((f) => f.url as string)));
    sb.from("favoritos").select("profissional_id").eq("profissional_id", id).maybeSingle().then(({ data }) => setFavorito(!!data));
    carregarAvaliacoes();
  }, [id, carregarAvaliacoes]);

  async function alternarFavorito() {
    if (!perfil) return;
    const sb = supabase();
    setFavorito(!favorito);
    if (favorito) await sb.from("favoritos").delete().eq("vizinho_id", perfil.id).eq("profissional_id", id);
    else await sb.from("favoritos").insert({ vizinho_id: perfil.id, profissional_id: id });
  }

  async function conversar() {
    if (!perfil) return;
    try { router.push(`/mensagens/${await abrirConversa(perfil.id, id)}`); }
    catch (e) { setErro(mensagemErro(e)); }
  }

  async function denunciar() {
    if (!perfil || !motivo.trim()) return;
    const { error } = await supabase().from("denuncias").insert({ autor_id: perfil.id, alvo_id: id, motivo: motivo.trim() });
    if (error) { setErro(mensagemErro(error)); return; }
    setDenuncia(false); setMotivo(""); setAviso("Obrigado. A equipe do Cerquita vai analisar.");
  }

  async function responder() {
    if (!resposta?.texto.trim()) return;
    const { error } = await supabase().rpc("responder_avaliacao", { p_id: resposta.a.id, p_texto: resposta.texto.trim() });
    if (error) { setErro(mensagemErro(error)); return; }
    setResposta(null); setAviso("Resposta publicada."); carregarAvaliacoes();
  }

  const textoCartao = () => `Agende comigo pelo Cerquita: ${prof?.categoria?.nome ?? "serviços"} com avaliações dos vizinhos.`;

  if (prof === undefined) return <Casca><Carregando /></Casca>;
  if (prof === null) return <Casca><Topo titulo="Profissional" voltar /><Vazio titulo="Profissional não encontrado" /></Casca>;

  return (
    <Casca>
      <Topo titulo="" voltar direita={vizinho && (
        <button className="voltar" aria-label="Favorito" onClick={alternarFavorito} style={{ color: "var(--terracota)" }}>
          {favorito ? I.coracaoCheio : I.coracao}
        </button>
      )} />

      <div className="pilha pilha-centro">
        <Avatar nome={prof.perfil.nome} foto={prof.perfil.foto_url} tamanho={104} />
        <h1>{prof.perfil.nome}</h1>
        <div className="linha" style={{ justifyContent: "center", gap: 8 }}>
          {prof.categoria && <span style={{ flex: "none" }}><EtiquetaCategoria slug={prof.categoria.slug} nome={prof.categoria.nome} /></span>}
          <span style={{ flex: "none" }}><Estrelas nota={prof.nota_media} total={prof.n_avaliacoes} /></span>
        </div>
        <Selos est={est} confirmacaoAutomatica={prof.confirmacao_automatica} experiencia={prof.experiencia_anos} />
        <ProvaSocial est={est} />
        {prof.bio && <p style={{ whiteSpace: "pre-wrap" }}>{prof.bio}</p>}
        {prof.formas_pagamento?.length > 0 && <span className="suave">Aceita: {prof.formas_pagamento.join(", ")}</span>}
      </div>

      {erro && <div className="aviso aviso-erro">{erro}</div>}
      {aviso && <div className="aviso aviso-ok">{aviso}</div>}
      {vizinho && <button className="botao botao-secundario" onClick={conversar}>{I.chat} Enviar mensagem</button>}
      {souEu && (
        <div className="cartao pilha">
          <strong>Este é o seu perfil, como os moradores veem</strong>
          <span className="suave">Mande o seu cartão para clientes antigos: eles reservam pelo Cerquita e deixam avaliação.</span>
          <div className="acoes">
            <a className="botao botao-verde" href={linkWhatsApp(`${textoCartao()} ${urlAbsoluta(`/c/${id}`)}`)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <button className="botao botao-secundario" onClick={async () => {
              const r = await compartilhar({ titulo: prof.perfil.nome, texto: textoCartao(), url: urlAbsoluta(`/c/${id}`) });
              if (r === "copiado") setAviso("Link do cartão copiado.");
            }}>Compartilhar cartão</button>
          </div>
        </div>
      )}

      {fotos.length > 0 && (
        <div className="rolagem-h">
          {fotos.map((f) => <div key={f} style={{ flex: "none", width: 140, height: 140, borderRadius: 12, background: `center/cover url(${f})` }} />)}
        </div>
      )}

      {servicos.length > 0 && (
        <div className="secao">
          <span className="secao-titulo">Serviços</span>
          <div className="lista">
            {servicos.map((s) => (
              <div key={s.id} className="item" style={{ cursor: "default" }}>
                <div className="item-corpo">
                  <span className="item-titulo">{s.nome}</span>
                  {s.descricao && <span className="suave">{s.descricao}</span>}
                  <span className="suave">{duracao(s.duracao_min)} · <span className="preco">{dinheiro(s.preco)}</span></span>
                </div>
                {vizinho && <Link href={`/reservar/${s.id}`} className="botao botao-pequeno" style={{ flex: "none" }}>Reservar</Link>}
              </div>
            ))}
          </div>
        </div>
      )}

      {produtos.length > 0 && (
        <div className="secao">
          <span className="secao-titulo">Encomendas</span>
          <div className="lista">
            {produtos.map((p) => (
              <div key={p.id} className="item" style={{ cursor: "default" }}>
                <div className="item-corpo">
                  <span className="item-titulo">{p.nome}</span>
                  {p.descricao && <span className="suave">{p.descricao}</span>}
                  <span className="suave">A partir de <span className="preco">{dinheiro(p.preco_base)}</span> · pedir com {p.antecedencia_dias} dia(s) de antecedência</span>
                </div>
                {vizinho && <Link href={`/encomendar/${p.id}`} className="botao botao-pequeno" style={{ flex: "none" }}>Encomendar</Link>}
              </div>
            ))}
          </div>
        </div>
      )}

      {servicos.length === 0 && produtos.length === 0 && <Vazio titulo="Ainda sem serviços cadastrados" />}
      {vizinho && prof.categoria && (
        <Link href={`/orcamentos/novo?categoria=${prof.categoria.slug}`} className="botao botao-texto" style={{ alignSelf: "center" }}>
          Precisa de algo diferente? Peça um orçamento
        </Link>
      )}

      <div className="secao">
        <span className="secao-titulo">Avaliações</span>
        {avaliacoes.length === 0 ? <p className="suave">Ainda não há avaliações.</p> : avaliacoes.map((a) => (
          <div key={a.id} className="cartao pilha" style={{ gap: 6, padding: 14 }}>
            <div className="linha" style={{ justifyContent: "space-between" }}>
              <strong style={{ flex: "none" }}>{a.autor}</strong>
              <span className="estrelas" style={{ flex: "none" }}>{"★".repeat(a.nota)}{"☆".repeat(5 - a.nota)}</span>
            </div>
            {a.comentario && <p>{a.comentario}</p>}
            <span className="suave" style={{ fontSize: 12 }}>{dataCurta(a.created_at)}</span>
            {a.resposta && (
              <div style={{ borderLeft: "3px solid var(--petroleo)", paddingLeft: 10 }}>
                <span className="suave" style={{ fontSize: 12, fontWeight: 700 }}>Resposta de {prof.perfil.nome.split(" ")[0]}</span>
                <p style={{ fontSize: 15 }}>{a.resposta}</p>
              </div>
            )}
            {souEu && !a.resposta && (
              <button className="link-pequeno" onClick={() => setResposta({ a, texto: "" })}>Responder publicamente</button>
            )}
          </div>
        ))}
      </div>

      {vizinho && <button className="botao botao-texto" style={{ alignSelf: "center", color: "var(--texto-suave)" }} onClick={() => setDenuncia(true)}>Denunciar este perfil</button>}

      <Folha aberta={denuncia} aoFechar={() => setDenuncia(false)}>
        <h2>Denunciar</h2>
        <p className="suave">Conte o que aconteceu. Só a equipe do Cerquita vai ler.</p>
        <textarea rows={4} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <button className="botao" disabled={!motivo.trim()} onClick={denunciar}>Enviar denúncia</button>
      </Folha>
      <Folha aberta={!!resposta} aoFechar={() => setResposta(null)}>
        {resposta && (
          <>
            <h2>Responder {resposta.a.autor}</h2>
            <p className="suave">A resposta fica pública, embaixo da avaliação. Agradeça e, se algo deu errado, explique com calma: quem lê repara mais na resposta do que na nota.</p>
            <textarea rows={4} maxLength={1000} value={resposta.texto} onChange={(e) => setResposta({ ...resposta, texto: e.target.value })} placeholder="Obrigada pela confiança! …" />
            <button className="botao" disabled={!resposta.texto.trim()} onClick={responder}>Publicar resposta</button>
          </>
        )}
      </Folha>
    </Casca>
  );
}
