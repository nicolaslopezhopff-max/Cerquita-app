"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { compartilhar, linkWhatsApp, urlAbsoluta } from "@/lib/compartilhar";
import { plural, tempoResposta, useEstatisticas } from "@/lib/estatisticas";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Carregando, Casca, Folha, I } from "@/components/UI";
import { IconeVoltar } from "@/components/Icones";
import { Dados, type Dado } from "@/components/Dados";
import { dataCurta, duracao, precoCurto } from "@/lib/formatos";
import type { Produto, Servico } from "@/lib/tipos";
import { estilo } from "@/components/Categorias";
import css from "@/components/Visual.module.css";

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

  const barra = (
    <div className={`${css.barra} ${css.barraVoltar}`}>
      <button aria-label="Voltar" onClick={() => router.back()}><IconeVoltar tamanho={26} /></button>
      {vizinho && prof && (
        <button aria-label="Favorito" aria-pressed={favorito} onClick={alternarFavorito}>{favorito ? I.coracaoCheio : I.coracao}</button>
      )}
    </div>
  );

  if (prof === undefined) return <Casca><div className={css.tela}>{barra}<Carregando /></div></Casca>;
  if (prof === null) return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <section className={`${css.grupo} ${css.vazio}`}><strong>Profissional não encontrado</strong><p>Este perfil não está mais disponível.</p></section>
      </div>
    </Casca>
  );

  const foto = prof.perfil.foto_url;
  const tempo = tempoResposta(est?.resposta_min);
  const dados: Dado[] = [];
  if (est?.vizinhos_do_condominio) dados.push({ icone: I.pessoa, rotulo: "Já contrataram aqui", valor: plural(est.vizinhos_do_condominio, "vizinho", "vizinhos") });
  if (est && est.clientes_que_voltaram > 0) dados.push({ icone: I.repetir, rotulo: "Voltaram a contratar", valor: plural(est.clientes_que_voltaram, "cliente", "clientes") });
  if (prof.experiencia_anos) dados.push({ icone: I.escudo, rotulo: "Experiência", valor: plural(prof.experiencia_anos, "ano", "anos") });
  if (prof.confirmacao_automatica) dados.push({ icone: I.calendario, rotulo: "Confirmação", valor: "Na hora" });
  if (tempo) dados.push({ icone: I.relogio, rotulo: "Responde", valor: tempo.replace("Responde em", "Em") });
  if (prof.formas_pagamento?.length > 0) dados.push({ icone: I.cartao, rotulo: "Pagamento", valor: prof.formas_pagamento });

  return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <header className={css.apresentacao}>
          <div className={css.foto} style={foto ? { backgroundImage: `url(${foto})` } : undefined}>{!foto && estilo(prof.categoria?.slug).icone}</div>
          <h1>{prof.perfil.nome}</h1>
          {prof.categoria && <p>{prof.categoria.nome}{est?.destaque && ", em destaque"}</p>}
          <p>{prof.n_avaliacoes
            ? <><b>★ {Number(prof.nota_media).toFixed(1).replace(".", ",")}</b> ({plural(prof.n_avaliacoes, "avaliação", "avaliações")})</>
            : "Novo no Cerquita"}</p>
          {vizinho && <button onClick={conversar}>{I.chat} Enviar mensagem</button>}
        </header>
        {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
        {aviso && <div className="aviso aviso-ok" role="status">{aviso}</div>}

        {souEu && (
          <section className={`${css.grupo} ${css.vazio}`}>
            <strong>Este é o seu perfil, como os moradores veem</strong>
            <p>Mande o seu cartão para clientes antigos: eles reservam pelo Cerquita e deixam avaliação.</p>
            <div className={css.botoes}>
              <a className={css.cheio} href={linkWhatsApp(`${textoCartao()} ${urlAbsoluta(`/c/${id}`)}`)} target="_blank" rel="noopener noreferrer">Mandar no WhatsApp</a>
              <button className={css.claro} onClick={async () => {
                const r = await compartilhar({ titulo: prof.perfil.nome, texto: textoCartao(), url: urlAbsoluta(`/c/${id}`) });
                if (r === "copiado") setAviso("Link do cartão copiado.");
              }}>Compartilhar cartão</button>
            </div>
          </section>
        )}

        {prof.bio && (
          <>
            <div className={css.titulo}><h2>Sobre</h2></div>
            <section className={css.grupo}><p className={css.texto}>{prof.bio}</p></section>
          </>
        )}
        {dados.length > 0 && <Dados itens={dados} />}

        {servicos.length > 0 && (
          <>
            <div className={css.titulo}><h2>Serviços</h2></div>
            <ul className={css.grupo}>
              {servicos.map((s) => (
                <li key={s.id} className={css.oferta}>
                  <div>
                    <h3>{s.nome}</h3>
                    {s.descricao && <p>{s.descricao}</p>}
                    <p><b>{precoCurto(s.preco)}</b>, {duracao(s.duracao_min)}</p>
                  </div>
                  {vizinho && <Link href={`/reservar/${s.id}`} className={css.pilula} aria-label={`Reservar ${s.nome}`}>Reservar</Link>}
                </li>
              ))}
            </ul>
          </>
        )}

        {produtos.length > 0 && (
          <>
            <div className={css.titulo}><h2>Encomendas</h2></div>
            <ul className={css.grupo}>
              {produtos.map((p) => (
                <li key={p.id} className={css.oferta}>
                  <div>
                    <h3>{p.nome}</h3>
                    {p.descricao && <p>{p.descricao}</p>}
                    <p>A partir de <b>{precoCurto(p.preco_base)}</b></p>
                    {p.antecedencia_dias > 0 && <p>Peça com {plural(p.antecedencia_dias, "dia", "dias")} de antecedência</p>}
                  </div>
                  {vizinho && <Link href={`/encomendar/${p.id}`} className={css.pilula} aria-label={`Encomendar ${p.nome}`}>Encomendar</Link>}
                </li>
              ))}
            </ul>
          </>
        )}

        {servicos.length === 0 && produtos.length === 0 && (
          <section className={`${css.grupo} ${css.vazio}`}><strong>Ainda sem serviços cadastrados</strong></section>
        )}

        {vizinho && prof.categoria && (
          <div className={css.grupo}>
            <Link href={`/orcamentos/novo?categoria=${prof.categoria.slug}`} className={css.linha}>
              {I.lista}
              <div><h3>Precisa de algo diferente?</h3><p>Descreva o serviço e receba propostas</p></div>
              {I.seta}
            </Link>
          </div>
        )}

        {fotos.length > 0 && (
          <>
            <div className={css.titulo}><h2>Fotos</h2></div>
            <div className={css.galeria} role="group" aria-label="Fotos do trabalho" tabIndex={0}>
              {fotos.map((f, i) => <div key={f} role="img" aria-label={`Foto ${i + 1} de ${fotos.length}`} style={{ backgroundImage: `url(${f})` }} />)}
            </div>
          </>
        )}

        <div className={css.titulo}><h2>Avaliações</h2></div>
        {avaliacoes.length === 0 ? <div className={`${css.grupo} ${css.vazio}`}><p>Ainda não há avaliações.</p></div> : (
          <ul className={css.grupo}>
            {avaliacoes.map((a) => (
              <li key={a.id} className={css.avaliacao}>
                <header>
                  <strong>{a.autor}</strong>
                  <span role="img" aria-label={`Nota ${a.nota} de 5`}>{"★".repeat(a.nota)}<i>{"★".repeat(5 - a.nota)}</i></span>
                </header>
                <small>{dataCurta(a.created_at)}</small>
                {a.comentario && <p>{a.comentario}</p>}
                {a.resposta && (
                  <div className={css.resposta}>
                    <strong>Resposta de {prof.perfil.nome.split(" ")[0]}</strong>
                    <p>{a.resposta}</p>
                  </div>
                )}
                {souEu && !a.resposta && (
                  <button className={css.acao} onClick={() => setResposta({ a, texto: "" })}>Responder publicamente</button>
                )}
              </li>
            ))}
          </ul>
        )}

        {vizinho && <button className={css.denunciar} onClick={() => setDenuncia(true)}>Denunciar este perfil</button>}

        <Folha aberta={denuncia} aoFechar={() => setDenuncia(false)}>
          <h2>Denunciar</h2>
          <p>Só a equipe do Cerquita vai ler.</p>
          <div><label htmlFor="motivo">O que aconteceu?</label><textarea id="motivo" rows={4} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
          <div className={css.botoes}>
            <button className={css.cheio} disabled={!motivo.trim()} onClick={denunciar}>Enviar denúncia</button>
            <button className={css.claro} onClick={() => setDenuncia(false)}>Voltar</button>
          </div>
        </Folha>
        <Folha aberta={!!resposta} aoFechar={() => setResposta(null)}>
          {resposta && (
            <>
              <h2>Responder {resposta.a.autor}</h2>
              <p>A resposta fica pública, embaixo da avaliação. Agradeça e, se algo deu errado, explique com calma: quem lê repara mais na resposta do que na nota.</p>
              <div><label htmlFor="resposta">Sua resposta</label><textarea id="resposta" rows={4} maxLength={1000} value={resposta.texto} onChange={(e) => setResposta({ ...resposta, texto: e.target.value })} placeholder="Obrigada pela confiança! …" /></div>
              <div className={css.botoes}>
                <button className={css.cheio} disabled={!resposta.texto.trim()} onClick={responder}>Publicar resposta</button>
                <button className={css.claro} onClick={() => setResposta(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
      </div>
    </Casca>
  );
}
