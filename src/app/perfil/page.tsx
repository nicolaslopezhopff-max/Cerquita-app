"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { enviarFoto } from "@/lib/imagem";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Casca, I } from "@/components/UI";
import { IconeMarca } from "@/components/Icones";
import { Recado, type Msg } from "@/components/Recado";
import { AtivarAvisos } from "@/components/Avisos";
import css from "@/components/Visual.module.css";
import { compartilhar, linkWhatsApp, urlAbsoluta } from "@/lib/compartilhar";
import { plural } from "@/lib/estatisticas";
import { dataCurta, dataSP, dinheiro, instante } from "@/lib/formatos";
import { FORMAS_PAGAMENTO, type Categoria } from "@/lib/tipos";

export default function Perfil() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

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
  const mudou = nome.trim() !== perfil.nome || (!souProf && (torre.trim() !== (perfil.torre ?? "") || apto.trim() !== (perfil.apto ?? "")));
  const completo = !!nome.trim() && (souProf || (!!torre.trim() && !!apto.trim()));

  return (
    <Casca>
      <div className={css.tela}>
        <div className={css.barra}><span className={css.marca}><IconeMarca tamanho={26} /> Cerquita</span>{perfil.is_admin && <Link href="/admin" className={css.barraLink}>{I.escudo} Admin</Link>}</div>
        <div className={`${css.topo} ${css.soTitulo}`}><h1>{souProf ? "Conta" : "Perfil"}</h1></div>
        <Recado msg={msg} setMsg={setMsg} />

        <section className={css.grupo}>
          <div className={css.conta}>
            <Avatar nome={perfil.nome} foto={perfil.foto_url} tamanho={72} />
            <div>
              <h2>{perfil.nome}</h2>
              {!souProf && perfil.torre && <p>Torre {perfil.torre}, apto {perfil.apto}</p>}
              <button className={css.acao} onClick={() => entrada.current?.click()}>{perfil.foto_url ? "Trocar foto" : "Adicionar foto"}</button>
            </div>
            <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => trocarFoto(e.target.files?.[0])} />
          </div>
          {souProf && <Link href={`/p/${perfil.id}`} className={`${css.linha} ${css.depois}`}>{I.pessoa}<h3>Ver como os clientes veem</h3>{I.seta}</Link>}
        </section>

        <div className={css.titulo}><h2>Seus dados</h2></div>
        <section className={`${css.grupo} ${css.campos}`}>
          <div><label htmlFor="nome">Nome</label><input id="nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
          {!souProf && (
            <div className={css.duplo}>
              <div><label htmlFor="torre">Torre</label><input id="torre" value={torre} onChange={(e) => setTorre(e.target.value)} /></div>
              <div><label htmlFor="apto">Apartamento</label><input id="apto" value={apto} onChange={(e) => setApto(e.target.value)} /></div>
            </div>
          )}
          <button className={css.cheio} disabled={!mudou || !completo} onClick={salvar}>Salvar</button>
        </section>

        <AtivarAvisos />
        {souProf ? <PerfilProfissional setMsg={setMsg} /> : <ConvidarVizinhos setMsg={setMsg} />}

        <div className={css.grupo}>
          <a className={css.linha} href={linkWhatsApp(textoIndicar())} target="_blank" rel="noopener noreferrer">
            {I.estrela}
            <div><h3>Indicar um profissional</h3><p>Conhece uma boa manicure, diarista ou eletricista? Mande o convite.</p></div>
            {I.seta}
          </a>
        </div>

        {penalizacoes.length > 0 && (
          <>
            <div className={css.titulo}><h2>Penalizações</h2></div>
            <ul className={css.grupo}>
              {penalizacoes.map((p, i) => <li key={i} className={css.oferta}><div><h3>{p.motivo}</h3><p>{dataCurta(p.created_at)}</p></div></li>)}
            </ul>
            <p className={css.nota}>Você tem {plural(penalizacoes.length, "penalização", "penalizações")}. Muitas penalizações podem ocultar seu perfil.</p>
          </>
        )}

        <div className={css.grupo}><button className={css.sair} onClick={sair}>Sair da conta</button></div>
      </div>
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
  // O link "Escolher plano" chega antes de esta parte carregar
  const pronto = !!dados;
  useEffect(() => { if (pronto && location.hash === "#plano") document.getElementById("plano")?.scrollIntoView(); }, [pronto]);

  async function carregarFotos() {
    if (!perfil) return;
    const { data } = await supabase().from("fotos_profissional").select("id, url").eq("profissional_id", perfil.id).order("ordem");
    setFotos(data ?? []);
  }

  async function salvar(campos: Partial<DadosProf>) {
    if (!perfil) return;
    const { error } = await supabase().from("profissionais").update(campos).eq("id", perfil.id);
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: "Perfil atualizado." });
    // Só troca o que foi salvo: recarregar tudo apagaria o texto que a pessoa ainda está escrevendo
    if (!error) setDados((d) => d && { ...d, ...campos });
  }

  async function escolherPlano(plano: "flex" | "pro") {
    const { error } = await supabase().rpc("escolher_plano", { p_plano: plano });
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: `Plano ${plano === "pro" ? "Pro" : "Flex"} escolhido.` });
    if (!error) setDados((d) => d && { ...d, plano });
  }

  async function adicionarFotos(lista: FileList | null) {
    if (!lista || !perfil) return;
    try {
      for (const f of Array.from(lista).slice(0, 6 - fotos.length)) {
        const url = await enviarFoto(f, "trabalho");
        await supabase().from("fotos_profissional").insert({ profissional_id: perfil.id, url, ordem: fotos.length });
      }
      carregarFotos();
    } catch (e) { setMsg({ tipo: "erro", texto: mensagemErro(e) }); }
  }

  if (!dados) return null;
  const emTeste = dados.teste_ate >= dataSP();
  const pendentes = cobrancas.filter((c) => !c.pago);
  const mudou = bio.trim() !== (dados.bio ?? "") || experiencia !== String(dados.experiencia_anos ?? "");
  const totalPendente = pendentes.reduce((s, c) => s + Number(c.valor), 0);

  return (
    <>
      {numeros && (
        <>
          <div className={css.titulo}><h2>Seus números</h2></div>
          <section className={`${css.grupo} ${css.numeros}`}>
            <div><strong>{dinheiro(numeros.receitaMes)}</strong>faturado este mês</div>
            <div><strong>{numeros.atendimentos}</strong>{numeros.atendimentos === 1 ? "atendimento" : "atendimentos"}</div>
            <div><strong>{numeros.clientes}</strong>{numeros.clientes === 1 ? "cliente" : "clientes"} no total</div>
            <div><strong>{numeros.novosMes}</strong>{numeros.novosMes === 1 ? "cliente novo" : "clientes novos"} este mês</div>
            <div><strong>{numeros.repetem}</strong>{numeros.repetem === 1 ? "cliente que voltou" : "clientes que voltaram"}</div>
            <div><strong>{numeros.avaliacoes ? numeros.nota.toFixed(1).replace(".", ",") : "–"}</strong>nota, {plural(numeros.avaliacoes, "avaliação", "avaliações")}</div>
          </section>
        </>
      )}

      <div className={css.titulo}><h2>Perfil profissional</h2></div>
      <section className={`${css.grupo} ${css.campos}`}>
        <div>
          <label htmlFor="categoria">O que você faz</label>
          <select id="categoria" value={dados.categoria_id ?? ""} onChange={(e) => salvar({ categoria_id: Number(e.target.value) })}>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="bio">Sobre você</label>
          <textarea id="bio" rows={4} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Sua experiência, o que você leva, como trabalha…" />
        </div>
        <div>
          <label htmlFor="experiencia">Anos de experiência</label>
          <input id="experiencia" inputMode="numeric" maxLength={2} value={experiencia} onChange={(e) => setExperiencia(e.target.value.replace(/\D/g, ""))} placeholder="Ex.: 5" />
        </div>
        <button className={css.cheio} disabled={!mudou} onClick={() => salvar({ bio: bio.trim() || null, experiencia_anos: experiencia ? Math.min(60, Number(experiencia)) : null })}>Salvar perfil</button>
      </section>

      <div className={css.titulo}><h2>Fotos dos trabalhos</h2><span>{fotos.length} de 6</span></div>
      <section className={`${css.grupo} ${css.trabalhos}`}>
        {fotos.map((f, i) => (
          <div key={f.id} style={{ backgroundImage: `url(${f.url})` }}>
            <button aria-label={`Remover foto ${i + 1}`} onClick={async () => { await supabase().from("fotos_profissional").delete().eq("id", f.id); carregarFotos(); }}>{I.fechar}</button>
          </div>
        ))}
        {fotos.length < 6 && <button onClick={() => entradaFotos.current?.click()}>{I.mais}Adicionar</button>}
        <input ref={entradaFotos} type="file" accept="image/*" multiple hidden style={{ display: "none" }} onChange={(e) => adicionarFotos(e.target.files)} />
      </section>

      <div className={css.titulo}><h2>Reservas</h2></div>
      <section className={css.grupo}>
        <label className={css.chave}>
          Confirmar automaticamente
          <input type="checkbox" checked={dados.confirmacao_automatica} onChange={(e) => salvar({ confirmacao_automatica: e.target.checked })} />
        </label>
      </section>
      <p className={css.nota}>O morador escolhe um horário livre e já fica confirmado, sem você precisar aceitar. Quem confirma na hora recebe mais reservas.</p>

      <div className={css.titulo}><h2>Pagamento que você aceita</h2></div>
      <section className={`${css.grupo} ${css.escolhas}`}>
        {FORMAS_PAGAMENTO.map((f) => {
          const ativo = !!dados.formas_pagamento?.includes(f);
          return (
            <button key={f} aria-pressed={ativo} onClick={() => salvar({
              formas_pagamento: ativo ? dados.formas_pagamento.filter((x) => x !== f) : [...(dados.formas_pagamento ?? []), f],
            })}><span>{f}</span>{ativo && I.check}</button>
          );
        })}
      </section>

      <div className={css.titulo}><h2>Divulgue seu cartão</h2></div>
      <section className={css.grupo}>
        <div className={css.campos}>
          <p>Um link com seus serviços, preços e avaliações para colocar no Instagram ou mandar no WhatsApp. Clientes antigos reservam pelo Cerquita e deixam avaliação.</p>
          <div className={css.botoes}>
            <a className={css.cheio} target="_blank" rel="noopener noreferrer"
              href={linkWhatsApp(`Agora dá para agendar comigo pelo Cerquita: ${urlAbsoluta(`/c/${perfil?.id}`)}`)}>Mandar no WhatsApp</a>
            <button className={css.claro} onClick={async () => {
              const r = await compartilhar({ titulo: perfil?.nome ?? "Cerquita", texto: "Agende comigo pelo Cerquita:", url: urlAbsoluta(`/c/${perfil?.id}`) });
              if (r === "copiado") setMsg({ tipo: "ok", texto: "Link do cartão copiado." });
            }}>Compartilhar</button>
          </div>
        </div>
        <Link href={`/c/${perfil?.id}`} className={`${css.linha} ${css.depois}`}>{I.cartao}<h3>Ver meu cartão</h3>{I.seta}</Link>
      </section>

      <div className={`${css.titulo} ${css.ancora}`} id="plano"><h2>Seu plano</h2></div>
      {!emTeste && dados.plano === "teste" && <div className={`aviso aviso-erro ${css.avisoPlano}`}>Seu período grátis acabou. Escolha um plano.</div>}
      <section className={`${css.grupo} ${css.escolhas}`}>
        <button aria-pressed={dados.plano === "flex"} onClick={() => escolherPlano("flex")}>
          <span>Flex, R$ 10 por cliente novo<small>Você só paga quando atende um cliente novo pelo Cerquita. Clientes que voltam não pagam de novo.</small></span>
          {dados.plano === "flex" && I.check}
        </button>
        <button aria-pressed={dados.plano === "pro"} onClick={() => escolherPlano("pro")}>
          <span>Pro, R$ 29 por mês<small>Clientes novos ilimitados. Compensa a partir de 3 clientes novos por mês.</small></span>
          {dados.plano === "pro" && I.check}
        </button>
      </section>
      {emTeste && <p className={css.nota}>Você está no período grátis até <strong>{dataCurta(instante(dados.teste_ate, "12:00"))}</strong>. Nada é cobrado até lá.</p>}

      <div className={css.titulo}><h2>Pagamentos ao Cerquita</h2></div>
      {pendentes.length === 0 ? <div className={`${css.grupo} ${css.vazio}`}><p>Nada pendente.</p></div> : (
        <>
          <ul className={css.grupo}>
            {pendentes.map((c) => (
              <li key={c.id} className={css.oferta}>
                <div><h3>{c.tipo === "pro_mensal" ? `Mensalidade Pro ${c.referencia ?? ""}` : "Cliente novo (Flex)"}</h3><p>{dataCurta(c.created_at)}</p></div>
                <b>{dinheiro(c.valor)}</b>
              </li>
            ))}
          </ul>
          <p className={`${css.nota} ${css.pagar}`}>
            <strong>{dinheiro(totalPendente)} pendente.</strong>{" "}
            {pix ? <>Pague por Pix para <strong>{pix.nome}</strong>, chave <strong>{pix.chave}</strong>.</> : "A equipe do Cerquita vai te enviar a chave Pix."}
          </p>
        </>
      )}
      {cobrancas.some((c) => c.pago) && <p className={css.nota}>Já pago: {dinheiro(cobrancas.filter((c) => c.pago).reduce((s, c) => s + Number(c.valor), 0))}</p>}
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
    <>
      <div className={css.titulo}><h2>Convide seus vizinhos</h2></div>
      <section className={css.grupo}>
        <div className={css.codigo}><span>Código do condomínio</span><strong>{convite.codigo}</strong></div>
        <div className={`${css.campos} ${css.depois}`}>
          <p>Quanto mais vizinhos, mais avaliações e mais profissionais querendo atender o condomínio.</p>
          <div className={css.botoes}>
            <a className={css.cheio} href={linkWhatsApp(texto)} target="_blank" rel="noopener noreferrer">Convidar pelo WhatsApp</a>
            <button className={css.claro} onClick={async () => {
              if ((await compartilhar({ titulo: "Cerquita", texto })) === "copiado") setMsg({ tipo: "ok", texto: "Convite copiado." });
            }}>Compartilhar</button>
          </div>
        </div>
      </section>
    </>
  );
}

/** Convite para um profissional de confiança entrar no Cerquita */
const textoIndicar = () => `Oi! Os moradores do meu condomínio contratam serviços pelo Cerquita. Você pode se cadastrar como profissional (2 meses grátis) e receber clientes pertinho: ${typeof window !== "undefined" ? urlAbsoluta("/cadastro") : ""}`;
