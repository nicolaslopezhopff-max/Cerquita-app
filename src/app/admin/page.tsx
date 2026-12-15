"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Etiqueta, STATUS_ENCOMENDA, STATUS_RESERVA, Vazio } from "@/components/UI";
import { Marca } from "@/components/Icones";
import { dataCurta, dataSP, dinheiro, hora, instante, somarDias } from "@/lib/formatos";
import { esquecerChavePublica, gerarChavesPush } from "@/lib/push";

type Aba = "resumo" | "profissionais" | "moradores" | "reservas" | "orcamentos" | "cobrancas" | "denuncias" | "condominio";
const ABAS: [Aba, string][] = [
  ["resumo", "Resumo"], ["profissionais", "Profissionais"], ["moradores", "Moradores"], ["reservas", "Reservas"], ["orcamentos", "Orçamentos"],
  ["cobrancas", "Cobranças"], ["denuncias", "Denúncias"], ["condominio", "Condomínio"],
];
type Msg = { tipo: "ok" | "erro"; texto: string } | null;

export default function Admin() {
  return <Guarda exige="com-perfil"><Painel /></Guarda>;
}

function Painel() {
  const { perfil, sair } = useAuth();
  const [aba, setAba] = useState<Aba>("resumo");
  const [msg, setMsg] = useState<Msg>(null);

  if (!perfil?.is_admin) {
    return (
      <main className="tela tela-centro">
        <Vazio titulo="Área restrita" texto="Esta página é só para a equipe do Cerquita." />
        <Link href="/inicio" className="botao botao-secundario">Voltar ao app</Link>
      </main>
    );
  }

  return (
    <main className="tela tela-larga">
      <div className="linha" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div style={{ flex: "none" }} className="linha"><Marca /><span className="etiqueta terracota" style={{ flex: "none" }}>Admin</span></div>
        <div className="linha" style={{ flex: "none", marginLeft: "auto" }}>
          <Link href="/inicio" className="botao botao-secundario botao-pequeno">Ver o app</Link>
          <button className="botao botao-texto botao-pequeno" onClick={sair}>Sair</button>
        </div>
      </div>
      <div className="abas">
        {ABAS.map(([k, r]) => <button key={k} className={"aba" + (aba === k ? " ativa" : "")} onClick={() => { setAba(k); setMsg(null); }}>{r}</button>)}
      </div>
      {msg && <div className={"aviso " + (msg.tipo === "ok" ? "aviso-ok" : "aviso-erro")}>{msg.texto}</div>}
      {aba === "resumo" && <Resumo />}
      {aba === "profissionais" && <Profissionais setMsg={setMsg} />}
      {aba === "moradores" && <Moradores />}
      {aba === "reservas" && <ReservasAdmin />}
      {aba === "orcamentos" && <OrcamentosAdmin />}
      {aba === "cobrancas" && <Cobrancas setMsg={setMsg} />}
      {aba === "denuncias" && <Denuncias setMsg={setMsg} />}
      {aba === "condominio" && <Condominio setMsg={setMsg} />}
    </main>
  );
}

function Resumo() {
  const [r, setR] = useState<Record<string, number> | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    supabase().rpc("admin_resumo").then(({ data, error }) => { if (error) setErro(mensagemErro(error)); else setR(data); });
  }, []);
  if (erro) return <div className="aviso aviso-erro">{erro}</div>;
  if (!r) return <Carregando />;
  const n = (k: string) => Number(r[k] ?? 0);
  const caixas: [string, string][] = [
    [String(n("vizinhos")), "moradores"],
    [String(n("profissionais")), `profissionais (${n("em_teste")} em teste)`],
    [`${n("plano_flex")} / ${n("plano_pro")}`, "Flex / Pro"],
    [String(n("reservas_proximas")), "reservas futuras"],
    [String(n("reservas_concluidas")), "atendimentos concluídos"],
    [String(n("reservas_canceladas")), "reservas canceladas"],
    [String(n("encomendas_total")), "encomendas"],
    [`${n("pedidos_abertos")} / ${n("pedidos_contratados")}`, "orçamentos abertos / contratados"],
    [String(n("lista_espera")), "na lista de espera"],
    [String(n("push_ativos")), "pessoas com avisos no celular"],
    [String(n("mensagens_total")), "mensagens trocadas"],
    [r.nota_media ? String(r.nota_media).replace(".", ",") : "–", `nota média (${n("avaliacoes_total")} avaliações)`],
    [String(n("penalizacoes")), "penalizações"],
    [dinheiro(n("cobrancas_pendentes")), "a receber (Pix)"],
    [dinheiro(n("cobrancas_pagas")), "já recebido"],
    [String(n("denuncias_abertas")), "denúncias abertas"],
    [String(n("usuarios_sem_perfil")), "contas sem cadastro completo"],
  ];
  return (
    <>
      <Notificacoes />
      <div className="numeros" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
        {caixas.map(([v, t]) => <div key={t} className="numero"><strong>{v}</strong><span>{t}</span></div>)}
      </div>
    </>
  );
}

type EstadoPushAdmin = { configurado: boolean; url: string | null; aparelhos: number; envios_24h: number; entregues_24h: number };

/** Ativa as notificações push: as chaves são geradas aqui no navegador e guardadas só no banco */
function Notificacoes() {
  const [e, setE] = useState<EstadoPushAdmin | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(() => {
    supabase().rpc("admin_estado_push").then(({ data, error }) => { if (error) setErro(mensagemErro(error)); else setE(data as EstadoPushAdmin); });
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function ativar() {
    setErro(""); setOcupado(true);
    try {
      const { publica, privada } = await gerarChavesPush();
      const { error } = await supabase().rpc("admin_configurar_push", { p_publica: publica, p_privada: privada, p_url: `${window.location.origin}/api/push` });
      if (error) throw error;
      esquecerChavePublica();
      carregar();
    } catch (x) { setErro(mensagemErro(x)); }
    setOcupado(false);
  }

  if (!e) return erro ? <div className="aviso aviso-erro">{erro}</div> : null;
  return (
    <div className="cartao pilha" style={{ marginBottom: 14 }}>
      <h2>Notificações no celular</h2>
      {e.configurado ? (
        <>
          <span className="suave">Ativadas. {e.aparelhos} aparelho(s) recebendo avisos · {e.entregues_24h} de {e.envios_24h} envios entregues nas últimas 24 h.</span>
          <span className="suave" style={{ fontSize: 13 }}>Endereço de envio: {e.url}</span>
        </>
      ) : (
        <>
          <span className="suave">Falta um passo: gerar as chaves das notificações. Elas são criadas aqui no seu navegador e guardadas só no banco do Cerquita. Depois disso, moradores e profissionais já conseguem ativar os avisos.</span>
          <button className="botao" disabled={ocupado} onClick={ativar}>{ocupado ? "Ativando…" : "Ativar notificações"}</button>
        </>
      )}
      {erro && <div className="aviso aviso-erro">{erro}</div>}
    </div>
  );
}

type ProfAdmin = {
  id: string; plano: string; teste_ate: string; oculto: boolean; nota_media: number; n_avaliacoes: number; created_at: string;
  perfil: { nome: string; foto_url: string | null }; categoria: { nome: string } | null;
  privado: { cpf_mei: string; telefone: string | null } | null;
  servicos: { id: string }[]; disponibilidade: { id: string }[];
};

function Profissionais({ setMsg }: { setMsg: (m: Msg) => void }) {
  const [lista, setLista] = useState<ProfAdmin[] | null>(null);
  const [penal, setPenal] = useState<Record<string, number>>({});
  const carregar = useCallback(async () => {
    const sb = supabase();
    const [p, pe] = await Promise.all([
      sb.from("profissionais").select("id, plano, teste_ate, oculto, nota_media, n_avaliacoes, created_at, perfil:profiles!profissionais_id_fkey(nome, foto_url), categoria:categorias(nome), privado:profissional_privado(cpf_mei, telefone), servicos(id), disponibilidade(id)").order("created_at", { ascending: false }),
      sb.from("penalizacoes").select("usuario_id"),
    ]);
    setLista((p.data as unknown as ProfAdmin[]) ?? []);
    const c: Record<string, number> = {};
    for (const x of pe.data ?? []) c[x.usuario_id] = (c[x.usuario_id] ?? 0) + 1;
    setPenal(c);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function atualizar(id: string, campos: Record<string, unknown>, ok: string) {
    const { error } = await supabase().from("profissionais").update(campos).eq("id", id);
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: ok });
    carregar();
  }

  if (!lista) return <Carregando />;
  if (!lista.length) return <Vazio titulo="Nenhum profissional cadastrado" />;
  const hoje = dataSP();
  return (
    <div className="lista">
      {lista.map((p) => (
        <div key={p.id} className="cartao pilha" style={{ padding: 14, gap: 8, opacity: p.oculto ? 0.7 : 1 }}>
          <div className="linha" style={{ alignItems: "flex-start" }}>
            <Avatar nome={p.perfil.nome} foto={p.perfil.foto_url} />
            <div className="item-corpo">
              <span className="item-titulo">{p.perfil.nome} {p.oculto && <span className="etiqueta vermelha">Oculto</span>}</span>
              <span className="suave">{p.categoria?.nome} · desde {dataCurta(p.created_at)}</span>
              <span className="suave">CPF/MEI {p.privado?.cpf_mei} · Tel. {p.privado?.telefone || "–"}</span>
              <span className="suave">
                {p.teste_ate >= hoje ? `Teste até ${dataCurta(instante(p.teste_ate, "12:00"))}` : "Teste terminado"} · Plano {p.plano === "teste" ? "não escolhido" : p.plano}
                {" "}· {p.servicos.length} serviço(s) · {p.disponibilidade.length ? "com horários" : "sem horários"}
                {" "}· ★ {p.n_avaliacoes ? Number(p.nota_media).toFixed(1).replace(".", ",") : "–"} · {penal[p.id] ?? 0} penalização(ões)
              </span>
            </div>
          </div>
          <div className="acoes">
            <Link href={`/p/${p.id}`} className="botao botao-secundario botao-pequeno">Ver perfil</Link>
            <button className="botao botao-secundario botao-pequeno" onClick={() => atualizar(p.id, { teste_ate: somarDias(p.teste_ate >= hoje ? p.teste_ate : hoje, 30) }, "Teste estendido em 30 dias.")}>+30 dias de teste</button>
            <button className={"botao botao-pequeno " + (p.oculto ? "botao-verde" : "botao-perigo")} onClick={() => atualizar(p.id, { oculto: !p.oculto }, p.oculto ? "Perfil visível de novo." : "Perfil ocultado.")}>
              {p.oculto ? "Mostrar" : "Ocultar"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Moradores() {
  const [lista, setLista] = useState<{ id: string; nome: string; torre: string | null; apto: string | null; created_at: string; is_admin: boolean }[] | null>(null);
  useEffect(() => {
    supabase().from("profiles").select("id, nome, torre, apto, created_at, is_admin").eq("tipo", "vizinho").order("created_at", { ascending: false })
      .then(({ data }) => setLista(data ?? []));
  }, []);
  if (!lista) return <Carregando />;
  if (!lista.length) return <Vazio titulo="Nenhum morador cadastrado" />;
  return (
    <div className="cartao" style={{ overflowX: "auto", padding: 8 }}>
      <table className="tabela">
        <thead><tr><th>Nome</th><th>Torre</th><th>Apto</th><th>Cadastro</th></tr></thead>
        <tbody>{lista.map((m) => (
          <tr key={m.id}><td>{m.nome} {m.is_admin && <span className="etiqueta terracota">admin</span>}</td><td>{m.torre}</td><td>{m.apto}</td><td>{dataCurta(m.created_at)}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

type ResAdmin = { id: string; inicio: string; status: string; preco: number; cancelada_tarde: boolean; torre: string | null; apto: string | null;
  servico: { nome: string } | null; vizinho: { nome: string } | null; prof: { perfil: { nome: string } } | null };
type EncAdmin = { id: string; data_entrega: string; status: string; preco: number | null;
  produto: { nome: string } | null; vizinho: { nome: string } | null; prof: { perfil: { nome: string } } | null };

function ReservasAdmin() {
  const [res, setRes] = useState<ResAdmin[] | null>(null);
  const [enc, setEnc] = useState<EncAdmin[]>([]);
  useEffect(() => {
    const sb = supabase();
    const prof = "prof:profissionais(perfil:profiles!profissionais_id_fkey(nome))";
    sb.from("reservas").select(`id, inicio, status, preco, cancelada_tarde, torre, apto, servico:servicos(nome), vizinho:profiles!reservas_vizinho_id_fkey(nome), ${prof}`)
      .order("inicio", { ascending: false }).limit(150).then(({ data }) => setRes((data as unknown as ResAdmin[]) ?? []));
    sb.from("encomendas").select(`id, data_entrega, status, preco, produto:produtos_encomenda(nome), vizinho:profiles!encomendas_vizinho_id_fkey(nome), ${prof}`)
      .order("data_entrega", { ascending: false }).limit(100).then(({ data }) => setEnc((data as unknown as EncAdmin[]) ?? []));
  }, []);
  if (!res) return <Carregando />;
  return (
    <>
      <span className="secao-titulo">Reservas ({res.length})</span>
      {res.length === 0 ? <Vazio titulo="Nenhuma reserva ainda" /> : (
        <div className="cartao" style={{ overflowX: "auto", padding: 8 }}>
          <table className="tabela">
            <thead><tr><th>Quando</th><th>Serviço</th><th>Profissional</th><th>Morador</th><th>Valor</th><th>Status</th></tr></thead>
            <tbody>{res.map((r) => (
              <tr key={r.id}>
                <td>{dataCurta(r.inicio)} {hora(r.inicio)}</td><td>{r.servico?.nome}</td><td>{r.prof?.perfil.nome}</td>
                <td>{r.vizinho?.nome} <span className="suave">T{r.torre} {r.apto}</span></td><td>{dinheiro(r.preco)}</td>
                <td><Etiqueta mapa={STATUS_RESERVA} status={r.status} cancelTarde={r.cancelada_tarde} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <span className="secao-titulo">Encomendas ({enc.length})</span>
      {enc.length === 0 ? <Vazio titulo="Nenhuma encomenda ainda" /> : (
        <div className="cartao" style={{ overflowX: "auto", padding: 8 }}>
          <table className="tabela">
            <thead><tr><th>Entrega</th><th>Produto</th><th>Profissional</th><th>Morador</th><th>Valor</th><th>Status</th></tr></thead>
            <tbody>{enc.map((e) => (
              <tr key={e.id}>
                <td>{dataCurta(instante(e.data_entrega, "12:00"))}</td><td>{e.produto?.nome}</td><td>{e.prof?.perfil.nome}</td>
                <td>{e.vizinho?.nome}</td><td>{e.preco != null ? dinheiro(e.preco) : "–"}</td>
                <td><Etiqueta mapa={STATUS_ENCOMENDA} status={e.status} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

type PedAdmin = { id: string; titulo: string; status: string; created_at: string; expira_em: string; torre: string | null;
  categoria: { nome: string } | null; vizinho: { nome: string } | null; propostas: { id: string; status: string }[] };

function OrcamentosAdmin() {
  const [lista, setLista] = useState<PedAdmin[] | null>(null);
  useEffect(() => {
    supabase().from("pedidos").select("id, titulo, status, created_at, expira_em, torre, categoria:categorias(nome), vizinho:profiles!pedidos_vizinho_id_fkey(nome), propostas(id, status)")
      .order("created_at", { ascending: false }).limit(150).then(({ data }) => setLista((data as unknown as PedAdmin[]) ?? []));
  }, []);
  if (!lista) return <Carregando />;
  if (!lista.length) return <Vazio titulo="Nenhum pedido de orçamento ainda" texto="Os moradores pedem orçamento em Reservas → Orçamentos ou quando não acham o que procuram na busca." />;
  const agora = Date.now();
  return (
    <div className="cartao" style={{ overflowX: "auto", padding: 8 }}>
      <table className="tabela">
        <thead><tr><th>Quando</th><th>Pedido</th><th>Categoria</th><th>Morador</th><th>Propostas</th><th>Status</th></tr></thead>
        <tbody>{lista.map((p) => (
          <tr key={p.id}>
            <td>{dataCurta(p.created_at)}</td><td>{p.titulo}</td><td>{p.categoria?.nome}</td>
            <td>{p.vizinho?.nome} <span className="suave">T{p.torre}</span></td><td>{p.propostas.length}</td>
            <td>{p.status === "contratado" ? <span className="etiqueta verde">Contratado</span>
              : p.status === "cancelado" ? <span className="etiqueta">Cancelado</span>
              : new Date(p.expira_em).getTime() < agora ? <span className="etiqueta">Expirado</span>
              : <span className="etiqueta amarela">Aberto</span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

type CobAdmin = { id: string; tipo: string; valor: number; referencia: string | null; pago: boolean; pago_em: string | null; created_at: string; prof: { perfil: { nome: string } } | null };

function Cobrancas({ setMsg }: { setMsg: (m: Msg) => void }) {
  const [lista, setLista] = useState<CobAdmin[] | null>(null);
  const carregar = useCallback(() => {
    supabase().from("cobrancas").select("*, prof:profissionais(perfil:profiles!profissionais_id_fkey(nome))").order("pago").order("created_at", { ascending: false })
      .then(({ data }) => setLista((data as unknown as CobAdmin[]) ?? []));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  async function marcar(c: CobAdmin) {
    const { error } = await supabase().from("cobrancas").update({ pago: !c.pago, pago_em: c.pago ? null : new Date().toISOString() }).eq("id", c.id);
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: c.pago ? "Marcada como pendente." : "Pagamento registrado." });
    carregar();
  }
  if (!lista) return <Carregando />;
  if (!lista.length) return <Vazio titulo="Nenhuma cobrança ainda" texto="Aparecem quando um profissional Flex atende um cliente novo ou quando vence a mensalidade Pro (sempre depois dos 2 meses grátis)." />;
  return (
    <div className="cartao" style={{ overflowX: "auto", padding: 8 }}>
      <table className="tabela">
        <thead><tr><th>Profissional</th><th>Tipo</th><th>Valor</th><th>Gerada</th><th>Status</th><th></th></tr></thead>
        <tbody>{lista.map((c) => (
          <tr key={c.id}>
            <td>{c.prof?.perfil.nome}</td>
            <td>{c.tipo === "pro_mensal" ? `Mensalidade ${c.referencia ?? ""}` : "Cliente novo (Flex)"}</td>
            <td>{dinheiro(c.valor)}</td><td>{dataCurta(c.created_at)}</td>
            <td>{c.pago ? <span className="etiqueta verde">Pago {c.pago_em && dataCurta(c.pago_em)}</span> : <span className="etiqueta amarela">Pendente</span>}</td>
            <td><button className={"botao botao-pequeno " + (c.pago ? "botao-secundario" : "botao-verde")} onClick={() => marcar(c)}>{c.pago ? "Desfazer" : "Marcar pago"}</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

type DenAdmin = { id: string; motivo: string; resolvida: boolean; created_at: string; alvo_id: string; autor: { nome: string } | null; alvo: { nome: string; tipo: string } | null };

function Denuncias({ setMsg }: { setMsg: (m: Msg) => void }) {
  const [lista, setLista] = useState<DenAdmin[] | null>(null);
  const carregar = useCallback(() => {
    supabase().from("denuncias").select("*, autor:profiles!denuncias_autor_id_fkey(nome), alvo:profiles!denuncias_alvo_id_fkey(nome, tipo)").order("resolvida").order("created_at", { ascending: false })
      .then(({ data }) => setLista((data as unknown as DenAdmin[]) ?? []));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  if (!lista) return <Carregando />;
  if (!lista.length) return <Vazio titulo="Nenhuma denúncia" />;
  return (
    <div className="lista">
      {lista.map((d) => (
        <div key={d.id} className="cartao pilha" style={{ padding: 14, gap: 6, opacity: d.resolvida ? 0.6 : 1 }}>
          <span><strong>{d.autor?.nome}</strong> denunciou <strong>{d.alvo?.nome}</strong> · {dataCurta(d.created_at)}</span>
          <p style={{ whiteSpace: "pre-wrap" }}>{d.motivo}</p>
          <div className="acoes">
            {d.alvo?.tipo === "profissional" && <Link href={`/p/${d.alvo_id}`} className="botao botao-secundario botao-pequeno">Ver perfil</Link>}
            <button className="botao botao-pequeno" onClick={async () => {
              const { error } = await supabase().from("denuncias").update({ resolvida: !d.resolvida }).eq("id", d.id);
              setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: d.resolvida ? "Reaberta." : "Marcada como resolvida." });
              carregar();
            }}>{d.resolvida ? "Reabrir" : "Marcar resolvida"}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Condominio({ setMsg }: { setMsg: (m: Msg) => void }) {
  const [recintos, setRecintos] = useState<{ id: string; nome: string; codigo: string }[] | null>(null);
  const [pix, setPix] = useState({ chave: "", nome: "" });
  const carregar = useCallback(async () => {
    const sb = supabase();
    const [r, c, p] = await Promise.all([
      sb.from("recintos").select("id, nome").order("nome"),
      sb.from("recinto_codigos").select("recinto_id, codigo"),
      sb.from("configuracoes").select("valor").eq("chave", "pix").maybeSingle(),
    ]);
    const cod = Object.fromEntries((c.data ?? []).map((x) => [x.recinto_id, x.codigo]));
    setRecintos((r.data ?? []).map((x) => ({ id: x.id, nome: x.nome, codigo: cod[x.id] ?? "" })));
    if (p.data?.valor) setPix({ chave: p.data.valor.chave ?? "", nome: p.data.valor.nome ?? "" });
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function novoCodigo(id: string) {
    const codigo = Array.from(crypto.getRandomValues(new Uint8Array(6))).map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
    const { error } = await supabase().rpc("trocar_codigo_recinto", { p_recinto: id, p_codigo: codigo });
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: `Novo código: ${codigo}. Atualize os cartazes.` });
    carregar();
  }
  async function renomear(id: string, nome: string) {
    const { error } = await supabase().from("recintos").update({ nome }).eq("id", id);
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: "Nome salvo." });
  }
  async function salvarPix() {
    const { error } = await supabase().from("configuracoes").update({ valor: pix }).eq("chave", "pix");
    setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: "Dados do Pix salvos. Os profissionais já veem na conta deles." });
  }

  if (!recintos) return <Carregando />;
  return (
    <>
      {recintos.map((r) => (
        <div key={r.id} className="cartao pilha">
          <div className="campo"><label>Nome do condomínio</label>
            <input defaultValue={r.nome} onBlur={(e) => e.target.value.trim() && e.target.value !== r.nome && renomear(r.id, e.target.value.trim())} />
          </div>
          <div className="linha">
            <div className="campo"><label>Código para os moradores</label>
              <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: "0.2em", color: "var(--terracota-escuro)" }}>{r.codigo}</div>
            </div>
            <button className="botao botao-secundario" style={{ flex: "none", width: "auto" }} onClick={() => novoCodigo(r.id)}>Gerar novo código</button>
          </div>
          <span className="suave">Troque o código se ele vazar para fora do condomínio. Quem já se cadastrou não é afetado.</span>
        </div>
      ))}
      <div className="cartao pilha">
        <h2>Pix para receber dos profissionais</h2>
        <div className="campo"><label>Chave Pix</label><input value={pix.chave} onChange={(e) => setPix({ ...pix, chave: e.target.value })} placeholder="E-mail, celular ou chave aleatória" /></div>
        <div className="campo"><label>Nome do titular</label><input value={pix.nome} onChange={(e) => setPix({ ...pix, nome: e.target.value })} /></div>
        <button className="botao" onClick={salvarPix}>Salvar Pix</button>
      </div>
    </>
  );
}
