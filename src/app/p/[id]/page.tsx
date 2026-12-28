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
import { dataCurta, dinheiro, duracao } from "@/lib/formatos";
import type { Produto, Servico } from "@/lib/tipos";
import { estilo } from "@/components/Categorias";
import css from "@/components/Telas.module.css";

const pagamento = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10.5h18" /></svg>
);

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
    <div className={css.barraPerfil}>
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
        <section className={`${css.bloco} ${css.vazio}`}><strong>Profissional não encontrado</strong><p>Este perfil não está mais disponível.</p></section>
      </div>
    </Casca>
  );

  const foto = prof.perfil.foto_url;
  const tempo = tempoResposta(est?.resposta_min);

  return (
    <Casca>
      <div className={css.tela}>
        {barra}
        {erro && <div className={`aviso aviso-erro ${css.mensagem}`} role="alert">{erro}</div>}
        {aviso && <div className={`aviso aviso-ok ${css.mensagem}`} role="status">{aviso}</div>}

        <section className={`${css.bloco} ${css.resumo}`}>
          <div className={css.identidade}>
            <div className={css.foto} style={foto ? { backgroundImage: `url(${foto})` } : undefined}>{!foto && estilo(prof.categoria?.slug).icone}</div>
            <div>
              <h1>{prof.perfil.nome}</h1>
              {prof.categoria && <div className={css.categoria}>{prof.categoria.nome}</div>}
              <div className={css.nota}>
                {prof.n_avaliacoes
                  ? <span>★ {Number(prof.nota_media).toFixed(1).replace(".", ",")} <small>({plural(prof.n_avaliacoes, "avaliação", "avaliações")})</small></span>
                  : <small>Novo no Cerquita</small>}
                {est?.destaque && <strong>Destaque</strong>}
              </div>
            </div>
          </div>
          {prof.bio && <p className={css.bio}>{prof.bio}</p>}
          <ul className={css.fatos}>
            {!!est?.vizinhos_do_condominio && (
              <li>{I.pessoa}<span>{plural(est.vizinhos_do_condominio, "vizinho daqui já contratou", "vizinhos daqui já contrataram")}{est.clientes_que_voltaram > 0 && ` e ${plural(est.clientes_que_voltaram, "cliente voltou", "clientes voltaram")}`}</span></li>
            )}
            {!!prof.experiencia_anos && <li>{I.escudo}<span>{plural(prof.experiencia_anos, "ano", "anos")} de experiência</span></li>}
            {prof.confirmacao_automatica && <li>{I.calendario}<span>Confirma a reserva na hora</span></li>}
            {tempo && <li>{I.relogio}<span>{tempo}</span></li>}
            {prof.formas_pagamento?.length > 0 && <li>{pagamento}<span>Aceita {prof.formas_pagamento.join(", ")}</span></li>}
          </ul>
          {vizinho && <button className={css.botaoContorno} onClick={conversar}>{I.chat} Enviar mensagem</button>}
        </section>

        {souEu && (
          <section className={`${css.bloco} ${css.resumo}`}>
            <div>
              <strong>Este é o seu perfil, como os moradores veem</strong>
              <p className={css.categoria}>Mande o seu cartão para clientes antigos: eles reservam pelo Cerquita e deixam avaliação.</p>
            </div>
            <div className={css.acoes}>
              <a className={css.botao} href={linkWhatsApp(`${textoCartao()} ${urlAbsoluta(`/c/${id}`)}`)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
              <button className={css.botaoContorno} onClick={async () => {
                const r = await compartilhar({ titulo: prof.perfil.nome, texto: textoCartao(), url: urlAbsoluta(`/c/${id}`) });
                if (r === "copiado") setAviso("Link do cartão copiado.");
              }}>Compartilhar cartão</button>
            </div>
          </section>
        )}

        {fotos.length > 0 && (
          <section className={css.bloco}>
            <div className={css.titulo}><h2>Fotos</h2></div>
            <div className={css.galeria}>
              {fotos.map((f) => <div key={f} style={{ backgroundImage: `url(${f})` }} />)}
            </div>
          </section>
        )}

        {servicos.length > 0 && (
          <section className={css.bloco}>
            <div className={css.titulo}><h2>Serviços</h2></div>
            <ul className={css.linhas}>
              {servicos.map((s) => (
                <li key={s.id}>
                  <div>
                    <h3>{s.nome}</h3>
                    {s.descricao && <p>{s.descricao}</p>}
                    <p><strong>{dinheiro(s.preco)}</strong>, {duracao(s.duracao_min)}</p>
                  </div>
                  {vizinho && <Link href={`/reservar/${s.id}`} className={css.reservar} aria-label={`Reservar ${s.nome}`}>Reservar</Link>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {produtos.length > 0 && (
          <section className={css.bloco}>
            <div className={css.titulo}><h2>Encomendas</h2></div>
            <ul className={css.linhas}>
              {produtos.map((p) => (
                <li key={p.id}>
                  <div>
                    <h3>{p.nome}</h3>
                    {p.descricao && <p>{p.descricao}</p>}
                    <p>A partir de <strong>{dinheiro(p.preco_base)}</strong></p>
                    {p.antecedencia_dias > 0 && <p>Peça com {plural(p.antecedencia_dias, "dia", "dias")} de antecedência</p>}
                  </div>
                  {vizinho && <Link href={`/encomendar/${p.id}`} className={css.reservar} aria-label={`Encomendar ${p.nome}`}>Encomendar</Link>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {servicos.length === 0 && produtos.length === 0 && (
          <section className={`${css.bloco} ${css.vazio}`}><strong>Ainda sem serviços cadastrados</strong></section>
        )}

        {vizinho && prof.categoria && (
          <section className={`${css.bloco} ${css.pedir}`}>
            <p><strong>Precisa de algo diferente?</strong>Descreva o serviço e receba propostas.</p>
            <Link href={`/orcamentos/novo?categoria=${prof.categoria.slug}`} className={css.botao}>Pedir orçamento</Link>
          </section>
        )}

        <section className={css.bloco}>
          <div className={css.titulo}><h2>Avaliações</h2></div>
          {avaliacoes.length === 0 ? <p className={css.semNada}>Ainda não há avaliações.</p> : (
            <ul className={css.linhas}>
              {avaliacoes.map((a) => (
                <li key={a.id} className={css.avaliacao}>
                  <header>
                    <strong>{a.autor}</strong>
                    <span role="img" aria-label={`Nota ${a.nota} de 5`}>{"★".repeat(a.nota)}{"☆".repeat(5 - a.nota)}</span>
                  </header>
                  {a.comentario && <p className={css.comentario}>{a.comentario}</p>}
                  <p>{dataCurta(a.created_at)}</p>
                  {a.resposta && (
                    <div className={css.resposta}>
                      <strong>Resposta de {prof.perfil.nome.split(" ")[0]}</strong>
                      <p>{a.resposta}</p>
                    </div>
                  )}
                  {souEu && !a.resposta && (
                    <button className={css.linkVerde} onClick={() => setResposta({ a, texto: "" })}>Responder publicamente</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {vizinho && <button className={css.denunciar} onClick={() => setDenuncia(true)}>Denunciar este perfil</button>}

        <Folha aberta={denuncia} aoFechar={() => setDenuncia(false)}>
          <div className={`${css.formulario} ${css.naFolha}`}>
            <h2>Denunciar</h2>
            <p>Só a equipe do Cerquita vai ler.</p>
            <div><label htmlFor="motivo">O que aconteceu?</label><textarea id="motivo" rows={4} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
            <button className={css.botao} disabled={!motivo.trim()} onClick={denunciar}>Enviar denúncia</button>
          </div>
        </Folha>
        <Folha aberta={!!resposta} aoFechar={() => setResposta(null)}>
          {resposta && (
            <div className={`${css.formulario} ${css.naFolha}`}>
              <h2>Responder {resposta.a.autor}</h2>
              <p>A resposta fica pública, embaixo da avaliação. Agradeça e, se algo deu errado, explique com calma: quem lê repara mais na resposta do que na nota.</p>
              <div><label htmlFor="resposta">Sua resposta</label><textarea id="resposta" rows={4} maxLength={1000} value={resposta.texto} onChange={(e) => setResposta({ ...resposta, texto: e.target.value })} placeholder="Obrigada pela confiança! …" /></div>
              <button className={css.botao} disabled={!resposta.texto.trim()} onClick={responder}>Publicar resposta</button>
            </div>
          )}
        </Folha>
      </div>
    </Casca>
  );
}
