"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { enviarFoto } from "@/lib/imagem";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Casca, I, Topo } from "@/components/UI";
import { dataCurta, dataSP, dinheiro, instante } from "@/lib/formatos";
import type { Categoria } from "@/lib/tipos";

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
  return (
    <Casca>
      <Topo titulo={souProf ? "Minha conta" : "Meu perfil"} direita={perfil.is_admin && <Link href="/admin" className="botao botao-secundario botao-pequeno" style={{ flex: "none" }}>{I.escudo} Admin</Link>} />

      <div className="pilha" style={{ alignItems: "center" }}>
        <button onClick={() => entrada.current?.click()} style={{ border: "none", background: "none", cursor: "pointer", padding: 0 }} aria-label="Trocar foto">
          <Avatar nome={perfil.nome} foto={perfil.foto_url} tamanho={96} />
        </button>
        <span className="suave">Toque na foto para trocar</span>
        <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => trocarFoto(e.target.files?.[0])} />
        {souProf && <Link href={`/p/${perfil.id}`}>Ver meu perfil como os clientes veem</Link>}
      </div>

      {msg && <div className={"aviso " + (msg.tipo === "ok" ? "aviso-ok" : "aviso-erro")}>{msg.texto}</div>}

      <div className="cartao pilha">
        <div className="campo"><label>Nome</label><input value={nome} onChange={(e) => setNome(e.target.value)} /></div>
        {!souProf && (
          <div className="linha">
            <div className="campo"><label>Torre</label><input value={torre} onChange={(e) => setTorre(e.target.value)} /></div>
            <div className="campo"><label>Apartamento</label><input value={apto} onChange={(e) => setApto(e.target.value)} /></div>
          </div>
        )}
        <button className="botao" onClick={salvar}>Salvar</button>
      </div>

      {souProf && <PerfilProfissional setMsg={setMsg} />}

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

type DadosProf = { bio: string | null; categoria_id: number | null; plano: string; teste_ate: string };
type Cobranca = { id: string; tipo: string; valor: number; referencia: string | null; pago: boolean; created_at: string };
type Numeros = { atendimentos: number; receitaMes: number; clientes: number; novosMes: number; repetem: number; nota: number; avaliacoes: number };

function PerfilProfissional({ setMsg }: { setMsg: (m: Msg) => void }) {
  const { perfil } = useAuth();
  const [dados, setDados] = useState<DadosProf | null>(null);
  const [bio, setBio] = useState("");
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
      sb.from("profissionais").select("bio, categoria_id, plano, teste_ate, nota_media, n_avaliacoes").eq("id", perfil.id).single(),
      sb.from("categorias").select("*").order("ordem"),
      sb.from("fotos_profissional").select("id, url").eq("profissional_id", perfil.id).order("ordem"),
      sb.from("cobrancas").select("*").eq("profissional_id", perfil.id).order("created_at", { ascending: false }),
      sb.from("configuracoes").select("valor").eq("chave", "pix").maybeSingle(),
      sb.from("reservas").select("vizinho_id, preco, inicio").eq("profissional_id", perfil.id).eq("status", "concluida").order("inicio"),
      sb.from("encomendas").select("vizinho_id, preco, data_entrega").eq("profissional_id", perfil.id).eq("status", "entregue"),
    ]);
    setDados(p.data as DadosProf);
    setBio(p.data?.bio ?? "");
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
