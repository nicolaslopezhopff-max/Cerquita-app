"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { enviarFoto } from "@/lib/imagem";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Casca, I, Topo } from "@/components/UI";
import { AtivarAvisos } from "@/components/Avisos";
import css from "@/components/Telas.module.css";
import { compartilhar, linkWhatsApp, urlAbsoluta } from "@/lib/compartilhar";
import { plural } from "@/lib/estatisticas";
import { dataCurta, dataSP, dinheiro, instante } from "@/lib/formatos";
import { FORMAS_PAGAMENTO, type Categoria } from "@/lib/tipos";

export default function Perfil() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

type Msg = { tipo: "ok" | "erro"; texto: string } | null;

function Conteudo() {
  const { perfil, recarregarPerfil, sair } = useAuth();
  const [nome, setNome] = useState(perfil?.nome ?? "");
  const [torre, setTorre] = useState(perfil?.torre ?? "");
  const [apto, setApto] = useState(perfil?.apto ?? "");
  const [msg, setMsg] = useState<Msg>(null);
  const [penalizacoes, setPenalizacoes] = useState<{ motivo: string; created_at: string }[]>([]);
  const entrada = useRef<HTMLInputElement>(null);
  const souProf = perfil?.tipo === "profissional";

  useEffect(() => {
    if (!perfil) return;
    supabase().from("penalizacoes").select("motivo, created_at").eq("usuario_id", perfil.id).order("created_at", { ascending: false })
      .then(({ data }) => setPenalizacoes(data ?? []));
  }, [perfil]);

  async function salvar() {
    if (!perfil) return;
    setMsg(null);
    const dados: Record<string, string> = { nome: nome.trim() };
    if (!souProf) { dados.torre = torre.trim(); dados.apto = apto.trim(); }
    const { error } = await supabase().from("profiles").update(dados).eq("id", perfil.id);
    if (error) { setMsg({ tipo: "erro", texto: mensagemErro(error) }); return; }
    await recarregarPerfil();
    setMsg({ tipo: "ok", texto: "Dados salvos." });
  }

  async function trocarFoto(f?: File) {
    if (!f || !perfil) return;
    setMsg(null);
    try {
      const url = await enviarFoto(f, "perfil");
      const { error } = await supabase().from("profiles").update({ foto_url: url }).eq("id", perfil.id);
      if (error) throw error;
      await recarregarPerfil();
    } catch (e) { setMsg({ tipo: "erro", texto: mensagemErro(e) }); }
  }

  if (!perfil) return null;

  const recado = msg && <div className={`aviso ${msg.tipo === "ok" ? "aviso-ok" : "aviso-erro"}${souProf ? "" : ` ${css.recadoFixo}`}`} role="status">{msg.texto}</div>;

  if (!souProf) return (
    <Casca>
      <div className={css.tela}>
        <div className={`${css.barraPerfil} ${css.barraTitulo}`}>
          <h1>Meu perfil</h1>
          {perfil.is_admin && <Link href="/admin" className={css.barraLink}>{I.escudo} Admin</Link>}
        </div>
        {recado}

        <section className={`${css.bloco} ${css.conta}`}>
          <Avatar nome={perfil.nome} foto={perfil.foto_url} tamanho={72} />
          <div>
            <h2>{perfil.nome}</h2>
            {perfil.torre && <p>Torre {perfil.torre}, apto {perfil.apto}</p>}
            <button className={css.linkVerde} onClick={() => entrada.current?.click()}>{perfil.foto_url ? "Trocar foto" : "Adicionar foto"}</button>
          </div>
          <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => trocarFoto(e.target.files?.[0])} />
        </section>

        <section className={`${css.bloco} ${css.formulario}`}>
          <h2>Seus dados</h2>
          <div><label htmlFor="nome">Nome</label><input id="nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          <div className={css.duplo}>
            <div><label htmlFor="torre">Torre</label><input id="torre" value={torre} onChange={(e) => setTorre(e.target.value)} /></div>
            <div><label htmlFor="apto">Apartamento</label><input id="apto" value={apto} onChange={(e) => setApto(e.target.value)} /></div>
          </div>
          <button className={css.botao} onClick={salvar}>Salvar</button>
        </section>

        <AtivarAvisos />
        <ConvidarVizinhos setMsg={setMsg} />

        <section className={`${css.bloco} ${css.pedir}`}>
          <div><strong>Conhece um bom profissional?</strong>Manicure, diarista, confeiteira, eletricista… Mande o convite.</div>
          <a className={css.botaoContorno} href={linkWhatsApp(textoIndicar())} target="_blank" rel="noopener noreferrer">Indicar</a>
        </section>

        {penalizacoes.length > 0 && (
          <section className={css.bloco}>
            <div className={css.titulo}><h2>Penalizações</h2></div>
            <p className={`${css.semNada} ${css.alerta}`}>Você tem {plural(penalizacoes.length, "penalização", "penalizações")}. Muitas penalizações podem ocultar seu perfil.</p>
            <ul className={css.linhas}>
              {penalizacoes.map((p, i) => <li key={i}><p>{p.motivo}</p><p className={css.data}>{dataCurta(p.created_at)}</p></li>)}
            </ul>
          </section>
        )}

        <section className={css.bloco}><button className={css.sair} onClick={sair}>Sair da conta</button></section>
      </div>
    </Casca>
  );

  // Conta do profissional: ainda com o visual anterior
  return (
    <Casca>
      <Topo titulo="Minha conta" direita={perfil.is_admin && <Link href="/admin" className="botao botao-secundario botao-pequeno" style={{ flex: "none" }}>{I.escudo} Admin</Link>} />

      <div className="pilha" style={{ alignItems: "center" }}>
        <button onClick={() => entrada.current?.click()} style={{ border: "none", background: "none", cursor: "pointer", padding: 0 }} aria-label="Trocar foto">
          <Avatar nome={perfil.nome} foto={perfil.foto_url} tamanho={96} />
        </button>
        <span className="suave">Toque na foto para trocar</span>
        <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => trocarFoto(e.target.files?.[0])} />
        <Link href={`/p/${perfil.id}`}>Ver meu perfil como os clientes veem</Link>
      </div>

      {recado}

      <div className="cartao pilha">
        <div className="campo"><label>Nome</label><input value={nome} onChange={(e) => setNome(e.target.value)} /></div>
        <button className="botao" onClick={salvar}>Salvar</button>
      </div>

      <AtivarAvisos />
      <PerfilProfissional setMsg={setMsg} />
      <IndicarProfissional />

      {penalizacoes.length > 0 && (
        <div className="secao">
          <span className="secao-titulo">Penalizações</span>
          <div className="aviso aviso-erro">Você tem {penalizacoes.length} penalização(ões). Muitas penalizações podem ocultar seu perfil.</div>
          {penalizacoes.map((p, i) => <span key={i} className="suave">{dataCurta(p.created_at)} · {p.motivo}</span>)}
        </div>
      )}

      <button className="botao botao-secundario" onClick={sair}>Sair da conta</button>
    </Casca>
  );
}

type DadosProf = {
  bio: string | null; categoria_id: number | null; plano: string; teste_ate: string;
  confirmacao_automatica: boolean; formas_pagamento: string[]; experiencia_anos: number | null;
};
type Cobranca = { id: string; tipo: string; valor: number; referencia: string | null; pago: boolean; created_at: string };
type Numeros = { atendimentos: number; receitaMes: number; clientes: number; novosMes: number; repetem: number; nota: number; avaliacoes: number };

function PerfilProfissional({ setMsg }: { setMsg: (m: Msg) => void }) {
  const { perfil } = useAuth();
  const [dados, setDados] = useState<DadosProf | null>(null);
  const [bio, setBio] = useState("");
  const [experiencia, setExperiencia] = useState("");
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [fotos, setFotos] = useState<{ id: string; url: string }[]>([]);
  const [cobrancas, setCobrancas] = useState<Cobranca[]>([]);
  const [pix, setPix] = useState<{ chave: string; nome: string } | null>(null);
  const [numeros, setNumeros] = useState<Numeros | null>(null);
  const entradaFotos = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    if (!perfil) return;
    const sb = supabase();
    const [p, c, f, cb, cfg, r, e] = await Promise.all([
      sb.from("profissionais").select("bio, categoria_id, plano, teste_ate, nota_media, n_avaliacoes, confirmacao_automatica, formas_pagamento, experiencia_anos").eq("id", perfil.id).single(),
      sb.from("categorias").select("*").order("ordem"),
      sb.from("fotos_profissional").select("id, url").eq("profissional_id", perfil.id).order("ordem"),
      sb.from("cobrancas").select("*").eq("profissional_id", perfil.id).order("created_at", { ascending: false }),
      sb.from("configuracoes").select("valor").eq("chave", "pix").maybeSingle(),
      sb.from("reservas").select("vizinho_id, preco, inicio").eq("profissional_id", perfil.id).eq("status", "concluida").order("inicio"),
      sb.from("encomendas").select("vizinho_id, preco, data_entrega").eq("profissional_id", perfil.id).eq("status", "entregue"),
    ]);
    setDados(p.data as DadosProf);
    setBio(p.data?.bio ?? "");
    setExperiencia(p.data?.experiencia_anos != null ? String(p.data.experiencia_anos) : "");
    setCategorias((c.data as Categoria[]) ?? []);
    setFotos(f.data ?? []);
    setCobrancas((cb.data as Cobranca[]) ?? []);
    setPix(cfg.data?.valor?.chave ? cfg.data.valor : null);

    const mes = dataSP().slice(0, 7);
    const atend = [
      ...(r.data ?? []).map((x) => ({ v: x.vizinho_id as string, preco: Number(x.preco), dia: dataSP(new Date(x.inicio)) })),
      ...(e.data ?? []).map((x) => ({ v: x.vizinho_id as string, preco: Number(x.preco ?? 0), dia: x.data_entrega as string })),
    ].sort((a, b) => a.dia.localeCompare(b.dia));
    const primeira: Record<string, string> = {};
    const vezes: Record<string, number> = {};
    for (const a of atend) { primeira[a.v] ??= a.dia; vezes[a.v] = (vezes[a.v] ?? 0) + 1; }
    setNumeros({
      atendimentos: atend.length,
      receitaMes: atend.filter((a) => a.dia.startsWith(mes)).reduce((s, a) => s + a.preco, 0),
      clientes: Object.keys(vezes).length,
      novosMes: Object.values(primeira).filter((d) => d.startsWith(mes)).length,
      repetem: Object.values(vezes).filter((n) => n >= 2).length,
      nota: Number(p.data?.nota_media ?? 0),
      avaliacoes: p.data?.n_avaliacoes ?? 0,
    });
  }, [perfil]);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvar(campos: Partial<DadosProf>) {
    if (!perfil) return;
    const { error } = await supabase().from("profissionais").update(campos).eq("id", perfil.id);
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: "Perfil atualizado." });
    if (!error) carregar();
  }

  async function escolherPlano(plano: "flex" | "pro") {
    const { error } = await supabase().rpc("escolher_plano", { p_plano: plano });
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: `Plano ${plano === "pro" ? "Pro" : "Flex"} escolhido.` });
    if (!error) carregar();
  }

  async function adicionarFotos(lista: FileList | null) {
    if (!lista || !perfil) return;
    try {
      for (const f of Array.from(lista).slice(0, 6 - fotos.length)) {
        const url = await enviarFoto(f, "trabalho");
        await supabase().from("fotos_profissional").insert({ profissional_id: perfil.id, url, ordem: fotos.length });
      }
      carregar();
    } catch (e) { setMsg({ tipo: "erro", texto: mensagemErro(e) }); }
  }

  if (!dados) return null;
  const emTeste = dados.teste_ate >= dataSP();
  const pendentes = cobrancas.filter((c) => !c.pago);
  const totalPendente = pendentes.reduce((s, c) => s + Number(c.valor), 0);

  return (
    <>
      {numeros && (
        <div className="secao">
          <span className="secao-titulo">Seus números</span>
          <div className="numeros">
            <div className="numero"><strong>{numeros.atendimentos}</strong><span>atendimentos</span></div>
            <div className="numero"><strong>{dinheiro(numeros.receitaMes)}</strong><span>faturado este mês</span></div>
            <div className="numero"><strong>{numeros.novosMes}</strong><span>clientes novos este mês</span></div>
            <div className="numero"><strong>{numeros.repetem}</strong><span>clientes que voltaram</span></div>
            <div className="numero"><strong>{numeros.clientes}</strong><span>clientes no total</span></div>
            <div className="numero"><strong>{numeros.avaliacoes ? numeros.nota.toFixed(1).replace(".", ",") : "–"}</strong><span>nota ({numeros.avaliacoes} avaliações)</span></div>
          </div>
        </div>
      )}

      <div className="cartao pilha">
        <h2>Perfil profissional</h2>
        <div className="campo">
          <label>O que você faz</label>
          <select value={dados.categoria_id ?? ""} onChange={(e) => salvar({ categoria_id: Number(e.target.value) })}>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Sobre você</label>
          <textarea rows={4} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Sua experiência, o que você leva, como trabalha…" />
        </div>
        <button className="botao botao-secundario" onClick={() => salvar({ bio: bio.trim() || null })}>Salvar descrição</button>
        <div className="linha" style={{ alignItems: "flex-end" }}>
          <div className="campo">
            <label htmlFor="experiencia">Anos de experiência</label>
            <input id="experiencia" inputMode="numeric" maxLength={2} value={experiencia} onChange={(e) => setExperiencia(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 5" />
          </div>
          <button className="botao botao-secundario" style={{ flex: "none", width: "auto" }}
            onClick={() => salvar({ experiencia_anos: experiencia ? Math.min(60, Number(experiencia)) : null })}>Salvar</button>
        </div>
        <div className="campo">
          <label>Formas de pagamento que você aceita</label>
          <div className="chips">
            {FORMAS_PAGAMENTO.map((f) => {
              const ativo = dados.formas_pagamento?.includes(f);
              return (
                <button key={f} className={"chip" + (ativo ? " ativo" : "")} onClick={() => salvar({
                  formas_pagamento: ativo ? dados.formas_pagamento.filter((x) => x !== f) : [...(dados.formas_pagamento ?? []), f],
                })}>{f}</button>
              );
            })}
          </div>
        </div>
        <div className="campo">
          <label>Fotos dos seus trabalhos ({fotos.length}/6)</label>
          <div className="rolagem-h">
            {fotos.map((f) => (
              <div key={f.id} style={{ flex: "none", width: 90, height: 90, borderRadius: 10, background: `center/cover url(${f.url})`, position: "relative" }}>
                <button aria-label="Remover foto" onClick={async () => { await supabase().from("fotos_profissional").delete().eq("id", f.id); carregar(); }}
                  style={{ position: "absolute", top: 4, right: 4, border: "none", borderRadius: "50%", width: 24, height: 24, background: "rgba(0,0,0,.55)", color: "#fff", cursor: "pointer" }}>✕</button>
              </div>
            ))}
            {fotos.length < 6 && (
              <button onClick={() => entradaFotos.current?.click()} className="foto-perfil" style={{ width: 90, height: 90, borderRadius: 10, margin: 0, flex: "none" }}>{I.mais}</button>
            )}
          </div>
          <input ref={entradaFotos} type="file" accept="image/*" multiple hidden onChange={(e) => adicionarFotos(e.target.files)} />
        </div>
      </div>

      <div className="cartao pilha">
        <h2>Reservas</h2>
        <label className="interruptor">
          <span>
            <strong style={{ display: "block" }}>Confirmar reservas automaticamente</strong>
            <span className="suave">O morador escolhe um horário livre e já fica confirmado, sem você precisar aceitar. Quem confirma na hora recebe mais reservas.</span>
          </span>
          <input type="checkbox" checked={dados.confirmacao_automatica} onChange={(e) => salvar({ confirmacao_automatica: e.target.checked })} />
        </label>
      </div>

      <div className="cartao pilha">
        <h2>Divulgue seu cartão</h2>
        <span className="suave">Um link com seus serviços, preços e avaliações para colocar no Instagram ou mandar no WhatsApp. Clientes antigos reservam pelo Cerquita e deixam avaliação.</span>
        <div className="acoes">
          <a className="botao botao-verde" target="_blank" rel="noopener noreferrer"
            href={linkWhatsApp(`Agora dá para agendar comigo pelo Cerquita: ${urlAbsoluta(`/c/${perfil?.id}`)}`)}>WhatsApp</a>
          <button className="botao botao-secundario" onClick={async () => {
            const r = await compartilhar({ titulo: perfil?.nome ?? "Cerquita", texto: "Agende comigo pelo Cerquita:", url: urlAbsoluta(`/c/${perfil?.id}`) });
            if (r === "copiado") setMsg({ tipo: "ok", texto: "Link do cartão copiado." });
          }}>Compartilhar</button>
        </div>
        <Link href={`/c/${perfil?.id}`} className="link-pequeno">Ver meu cartão</Link>
      </div>

      <div className="cartao pilha" id="plano">
        <h2>Seu plano</h2>
        {emTeste
          ? <div className="aviso aviso-info">Você está no período grátis até <strong>{dataCurta(instante(dados.teste_ate, "12:00"))}</strong>. Nada é cobrado até lá.</div>
          : dados.plano === "teste" && <div className="aviso aviso-erro">Seu período grátis acabou. Escolha um plano.</div>}
        <button className={"escolha" + (dados.plano === "flex" ? " ativa" : "")} onClick={() => escolherPlano("flex")}>
          <span className="escolha-icone"><strong>R$10</strong></span>
          <span><strong>Flex</strong><span className="suave">R$ 10 por cada cliente novo que você atende pelo Cerquita. Clientes que voltam não pagam de novo.</span></span>
        </button>
        <button className={"escolha" + (dados.plano === "pro" ? " ativa" : "")} onClick={() => escolherPlano("pro")}>
          <span className="escolha-icone"><strong>R$29</strong></span>
          <span><strong>Pro</strong><span className="suave">R$ 29 por mês, clientes novos ilimitados. Compensa a partir de 3 clientes novos por mês.</span></span>
        </button>
      </div>

      <div className="cartao pilha">
        <h2>Pagamentos ao Cerquita</h2>
        {pendentes.length === 0 ? <p className="suave">Nada pendente.</p> : (
          <>
            <div className="aviso aviso-info">
              Pendente: <strong>{dinheiro(totalPendente)}</strong>.{" "}
              {pix ? <>Pague por Pix para <strong>{pix.nome}</strong>, chave <strong>{pix.chave}</strong>.</> : "A equipe do Cerquita vai te enviar a chave Pix."}
            </div>
            {pendentes.map((c) => (
              <span key={c.id} className="suave">{dataCurta(c.created_at)} · {c.tipo === "pro_mensal" ? `Mensalidade Pro ${c.referencia ?? ""}` : "Cliente novo (Flex)"} · {dinheiro(c.valor)}</span>
            ))}
          </>
        )}
        {cobrancas.some((c) => c.pago) && <span className="suave">Já pago: {dinheiro(cobrancas.filter((c) => c.pago).reduce((s, c) => s + Number(c.valor), 0))}</span>}
      </div>
    </>
  );
}

/** Morador: chamar vizinhos (com o código do condomínio pronto na mensagem) */
function ConvidarVizinhos({ setMsg }: { setMsg: (m: Msg) => void }) {
  const [convite, setConvite] = useState<{ condominio: string; codigo: string } | null>(null);
  useEffect(() => {
    supabase().rpc("meu_codigo_condominio").then(({ data }) => setConvite(((data as { condominio: string; codigo: string }[]) ?? [])[0] ?? null));
  }, []);
  if (!convite) return null;
  const texto = `Oi! Estou usando o Cerquita, o app de serviços do nosso condomínio (${convite.condominio}): manicure, cabeleireiro, reparos, bolos… com profissionais avaliados pelos vizinhos. Cadastre-se em ${urlAbsoluta("/cadastro")} com o código ${convite.codigo}.`;
  return (
    <section className={`${css.bloco} ${css.formulario}`}>
      <h2>Convide seus vizinhos</h2>
      <p>Quanto mais vizinhos, mais avaliações e mais profissionais querendo atender o condomínio.</p>
      <div className={css.codigo}><span>Código do condomínio</span><strong>{convite.codigo}</strong></div>
      <div className={css.acoes}>
        <a className={css.botao} href={linkWhatsApp(texto)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <button className={css.botaoContorno} onClick={async () => {
          if ((await compartilhar({ titulo: "Cerquita", texto })) === "copiado") setMsg({ tipo: "ok", texto: "Convite copiado." });
        }}>Compartilhar</button>
      </div>
    </section>
  );
}

/** Convite para um profissional de confiança entrar no Cerquita */
const textoIndicar = () => `Oi! Os moradores do meu condomínio contratam serviços pelo Cerquita. Você pode se cadastrar como profissional (2 meses grátis) e receber clientes pertinho: ${typeof window !== "undefined" ? urlAbsoluta("/cadastro") : ""}`;

function IndicarProfissional() {
  return (
    <div className="cartao chamada chamada-petroleo" style={{ padding: 14 }}>
      <span className="chamada-icone">🤝</span>
      <div className="item-corpo">
        <strong>Conhece um bom profissional?</strong>
        <span className="suave">Manicure, diarista, confeiteira, eletricista… Mande o convite.</span>
      </div>
      <a className="botao botao-secundario botao-pequeno" style={{ flex: "none" }} href={linkWhatsApp(textoIndicar())} target="_blank" rel="noopener noreferrer">Indicar</a>
    </div>
  );
}
