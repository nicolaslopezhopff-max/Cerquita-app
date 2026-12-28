"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, STATUS_ENCOMENDA, STATUS_RESERVA } from "@/components/UI";
import { Recado, type Msg } from "@/components/Recado";
import css from "@/components/Telas.module.css";
import { plural } from "@/lib/estatisticas";
import { dataCurta, dataSP, dinheiro, hora, instante, somarDias } from "@/lib/formatos";
import { esquecerChavePublica, gerarChavesPush } from "@/lib/push";

type Aba = "resumo" | "profissionais" | "moradores" | "reservas" | "orcamentos" | "cobrancas" | "denuncias" | "condominio";
const ABAS: [Aba, string][] = [
  ["resumo", "Resumo"], ["profissionais", "Profissionais"], ["moradores", "Moradores"], ["reservas", "Reservas"], ["orcamentos", "Orçamentos"],
  ["cobrancas", "Cobranças"], ["denuncias", "Denúncias"], ["condominio", "Condomínio"],
];

const Vazio = ({ titulo, texto }: { titulo: string; texto?: string }) => (
  <section className={`${css.bloco} ${css.vazio}`}><strong>{titulo}</strong>{texto && <p>{texto}</p>}</section>
);
const Estado = ({ cor, children }: { cor?: string; children: React.ReactNode }) => <p className={`${css.estado} ${css[cor ?? ""] ?? ""}`}>{children}</p>;

export default function Admin() {
  return <Guarda exige="com-perfil"><Painel /></Guarda>;
}

function Painel() {
  const { perfil, sair } = useAuth();
  const [aba, setAba] = useState<Aba>("resumo");
  const [msg, setMsg] = useState<Msg>(null);

  if (!perfil?.is_admin) {
    return (
      <main className="tela">
        <div className={css.tela}>
          <div className={`${css.barraPerfil} ${css.barraTitulo}`}><h1>Admin</h1></div>
          <section className={`${css.bloco} ${css.vazio}`}>
            <strong>Área restrita</strong><p>Esta página é só para a equipe do Cerquita.</p>
            <Link href="/inicio" className={css.botao}>Voltar ao app</Link>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="tela tela-larga">
      <div className={css.tela}>
        <div className={`${css.barraPerfil} ${css.barraTitulo}`}>
          <h1>Admin</h1>
          <Link href="/inicio" className={css.barraLink}>Ver o app</Link>
          <button className={css.sairBarra} onClick={sair}>Sair</button>
        </div>
        <Recado msg={msg} setMsg={setMsg} />
        <nav className={`${css.bloco} ${css.abas} ${css.abasAdmin}`}>
          {ABAS.map(([k, r]) => <button key={k} aria-pressed={aba === k} onClick={() => { setAba(k); setMsg(null); }}>{r}</button>)}
        </nav>
        {aba === "resumo" && <Resumo />}
        {aba === "profissionais" && <Profissionais setMsg={setMsg} />}
        {aba === "moradores" && <Moradores />}
        {aba === "reservas" && <ReservasAdmin />}
        {aba === "orcamentos" && <OrcamentosAdmin />}
        {aba === "cobrancas" && <Cobrancas setMsg={setMsg} />}
        {aba === "denuncias" && <Denuncias setMsg={setMsg} />}
        {aba === "condominio" && <Condominio setMsg={setMsg} />}
      </div>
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
  const grupos: [string, [string, string][]][] = [
    ["Pessoas", [
      [String(n("vizinhos")), "moradores"],
      [String(n("profissionais")), `profissionais, ${n("em_teste")} em teste`],
      [`${n("plano_flex")} / ${n("plano_pro")}`, "no Flex / no Pro"],
      [String(n("usuarios_sem_perfil")), "contas sem cadastro completo"],
      [String(n("push_ativos")), "pessoas com avisos no celular"],
    ]],
    ["Pedidos", [
      [String(n("reservas_proximas")), "reservas futuras"],
      [String(n("reservas_concluidas")), "atendimentos concluídos"],
      [String(n("reservas_canceladas")), "reservas canceladas"],
      [String(n("encomendas_total")), "encomendas"],
      [`${n("pedidos_abertos")} / ${n("pedidos_contratados")}`, "orçamentos abertos / contratados"],
      [String(n("lista_espera")), "na lista de espera"],
    ]],
    ["Dinheiro", [
      [dinheiro(n("cobrancas_pendentes")), "a receber por Pix"],
      [dinheiro(n("cobrancas_pagas")), "já recebido"],
    ]],
    ["Confiança", [
      [r.nota_media ? String(r.nota_media).replace(".", ",") : "–", `nota média, ${plural(n("avaliacoes_total"), "avaliação", "avaliações")}`],
      [String(n("denuncias_abertas")), "denúncias abertas"],
      [String(n("penalizacoes")), "penalizações"],
      [String(n("mensagens_total")), "mensagens trocadas"],
    ]],
  ];
  return (
    <>
      <Notificacoes />
      {grupos.map(([titulo, caixas]) => (
        <section key={titulo} className={`${css.bloco} ${css.formulario}`}>
          <h2>{titulo}</h2>
          <div className={`${css.numeros} ${css.numerosAdmin}`}>
            {caixas.map(([v, t]) => <div key={t}><strong>{v}</strong>{t}</div>)}
          </div>
        </section>
      ))}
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

  if (!e) return erro ? <div className={`aviso aviso-erro ${css.recado}`}>{erro}</div> : null;
  return (
    <section className={`${css.bloco} ${css.formulario}`}>
      <h2>Notificações no celular</h2>
      {e.configurado ? (
        <>
          <p>Ativadas em {plural(e.aparelhos, "aparelho", "aparelhos")}. Nas últimas 24 h, {e.entregues_24h} de {e.envios_24h} envios foram entregues.</p>
          <p className={css.quebra}>Endereço de envio: {e.url}</p>
        </>
      ) : (
        <>
          <p>Falta um passo: gerar as chaves das notificações. Elas são criadas aqui no seu navegador e guardadas só no banco do Cerquita. Depois disso, moradores e profissionais já conseguem ativar os avisos.</p>
          <button className={css.botao} disabled={ocupado} onClick={ativar}>{ocupado ? "Ativando…" : "Ativar notificações"}</button>
        </>
      )}
      {erro && <div className="aviso aviso-erro">{erro}</div>}
    </section>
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
  return lista.map((p) => (
    <section key={p.id} className={`${css.bloco} ${css.reserva}`}>
      <div className={css.pedido}>
        <Avatar nome={p.perfil.nome} foto={p.perfil.foto_url} tamanho={56} />
        <div>
          <h2>{p.perfil.nome}</h2>
          <p>{p.categoria?.nome}</p>
          {p.oculto && <Estado cor="vermelha">Oculto</Estado>}
        </div>
      </div>
      <dl className={css.ficha}>
        <dt>Cadastro</dt><dd>{dataCurta(p.created_at)}</dd>
        <dt>CPF ou MEI</dt><dd>{p.privado?.cpf_mei ?? "–"}</dd>
        <dt>Telefone</dt><dd>{p.privado?.telefone || "–"}</dd>
        <dt>Teste</dt><dd>{p.teste_ate >= hoje ? `até ${dataCurta(instante(p.teste_ate, "12:00"))}` : "terminado"}</dd>
        <dt>Plano</dt><dd>{p.plano === "teste" ? "não escolhido" : p.plano === "pro" ? "Pro" : "Flex"}</dd>
        <dt>Agenda</dt><dd>{plural(p.servicos.length, "serviço", "serviços")}, {p.disponibilidade.length ? "com horários" : "sem horários"}</dd>
        <dt>Nota</dt><dd>{p.n_avaliacoes ? `${Number(p.nota_media).toFixed(1).replace(".", ",")} (${plural(p.n_avaliacoes, "avaliação", "avaliações")})` : "–"}</dd>
        <dt>Penalizações</dt><dd>{penal[p.id] ?? 0}</dd>
      </dl>
      <div className={css.acoes}>
        <Link href={`/p/${p.id}`} className={css.botaoContorno}>Ver perfil</Link>
        <button className={css.botaoContorno} onClick={() => atualizar(p.id, { teste_ate: somarDias(p.teste_ate >= hoje ? p.teste_ate : hoje, 30) }, "Teste estendido em 30 dias.")}>Mais 30 dias</button>
        <button className={`${css.botaoContorno} ${p.oculto ? "" : css.perigo}`} onClick={() => atualizar(p.id, { oculto: !p.oculto }, p.oculto ? "Perfil visível de novo." : "Perfil ocultado.")}>
          {p.oculto ? "Mostrar" : "Ocultar"}
        </button>
      </div>
    </section>
  ));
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
    <section className={css.bloco}>
      <div className={css.titulo}><h2>{plural(lista.length, "morador", "moradores")}</h2></div>
      <ul className={css.linhas}>
        {lista.map((m) => (
          <li key={m.id}>
            <div><h3>{m.nome}</h3><p>Torre {m.torre ?? "–"}, apto {m.apto ?? "–"}</p>{m.is_admin && <Estado cor="verde">Admin</Estado>}</div>
            <p>{dataCurta(m.created_at)}</p>
          </li>
        ))}
      </ul>
    </section>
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
      {res.length === 0 ? <Vazio titulo="Nenhuma reserva ainda" /> : (
        <section className={css.bloco}>
          <div className={css.titulo}><h2>Reservas</h2><span className={css.data}>{res.length}</span></div>
          <ul className={css.linhas}>
            {res.map((r) => (
              <li key={r.id}>
                <div>
                  <h3>{r.servico?.nome}</h3>
                  <p>{dataCurta(r.inicio)} às {hora(r.inicio)}</p>
                  <p>{r.prof?.perfil.nome} para {r.vizinho?.nome}, torre {r.torre}, apto {r.apto}</p>
                  <Estado cor={STATUS_RESERVA[r.status]?.cor}>{r.cancelada_tarde ? "Cancelada em cima da hora" : STATUS_RESERVA[r.status]?.rotulo ?? r.status}</Estado>
                </div>
                <strong className={css.valor}>{dinheiro(r.preco)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      {enc.length === 0 ? <Vazio titulo="Nenhuma encomenda ainda" /> : (
        <section className={css.bloco}>
          <div className={css.titulo}><h2>Encomendas</h2><span className={css.data}>{enc.length}</span></div>
          <ul className={css.linhas}>
            {enc.map((e) => (
              <li key={e.id}>
                <div>
                  <h3>{e.produto?.nome}</h3>
                  <p>Entrega em {dataCurta(instante(e.data_entrega, "12:00"))}</p>
                  <p>{e.prof?.perfil.nome} para {e.vizinho?.nome}</p>
                  <Estado cor={STATUS_ENCOMENDA[e.status]?.cor}>{STATUS_ENCOMENDA[e.status]?.rotulo ?? e.status}</Estado>
                </div>
                <strong className={css.valor}>{e.preco != null ? dinheiro(e.preco) : "–"}</strong>
              </li>
            ))}
          </ul>
        </section>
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
  if (!lista.length) return <Vazio titulo="Nenhum pedido de orçamento ainda" texto="Os moradores pedem orçamento em Reservas, na aba Orçamentos, ou quando não acham o que procuram na busca." />;
  const agora = Date.now();
  return (
    <section className={css.bloco}>
      <div className={css.titulo}><h2>Pedidos de orçamento</h2><span className={css.data}>{lista.length}</span></div>
      <ul className={css.linhas}>
        {lista.map((p) => (
          <li key={p.id}>
            <div>
              <h3>{p.titulo}</h3>
              <p>{p.categoria?.nome}, {dataCurta(p.created_at)}</p>
              <p>{p.vizinho?.nome}, torre {p.torre ?? "–"}</p>
              {p.status === "contratado" ? <Estado cor="verde">Contratado</Estado>
                : p.status === "cancelado" ? <Estado>Cancelado</Estado>
                : new Date(p.expira_em).getTime() < agora ? <Estado>Expirado</Estado>
                : <Estado cor="amarela">Aberto</Estado>}
            </div>
            <p className={css.valor}>{plural(p.propostas.length, "proposta", "propostas")}</p>
          </li>
        ))}
      </ul>
    </section>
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
    <section className={css.bloco}>
      <div className={css.titulo}><h2>Cobranças</h2><span className={css.data}>{lista.length}</span></div>
      <ul className={css.linhas}>
        {lista.map((c) => (
          <li key={c.id}>
            <div>
              <h3>{c.prof?.perfil.nome}</h3>
              <p><strong>{dinheiro(c.valor)}</strong>, {c.tipo === "pro_mensal" ? `mensalidade ${c.referencia ?? ""}` : "cliente novo (Flex)"}</p>
              <p>Gerada em {dataCurta(c.created_at)}</p>
              {c.pago ? <Estado cor="verde">Pago {c.pago_em && `em ${dataCurta(c.pago_em)}`}</Estado> : <Estado cor="amarela">Pendente</Estado>}
            </div>
            <button className={c.pago ? css.linkVerde : css.reservar} onClick={() => marcar(c)}>{c.pago ? "Desfazer" : "Marcar pago"}</button>
          </li>
        ))}
      </ul>
    </section>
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
  return lista.map((d) => (
    <section key={d.id} className={`${css.bloco} ${css.reserva} ${d.resolvida ? css.apagada : ""}`}>
      <div>
        <p><strong>{d.autor?.nome}</strong> denunciou <strong>{d.alvo?.nome}</strong></p>
        <p className={css.data}>{dataCurta(d.created_at)}{d.resolvida && ", resolvida"}</p>
      </div>
      <p className={css.bio}>{d.motivo}</p>
      <div className={css.acoes}>
        {d.alvo?.tipo === "profissional" && <Link href={`/p/${d.alvo_id}`} className={css.botaoContorno}>Ver perfil</Link>}
        <button className={d.resolvida ? css.botaoContorno : css.botao} onClick={async () => {
          const { error } = await supabase().from("denuncias").update({ resolvida: !d.resolvida }).eq("id", d.id);
          setMsg(error ? { tipo: "erro", texto: mensagemErro(error) } : { tipo: "ok", texto: d.resolvida ? "Reaberta." : "Marcada como resolvida." });
          carregar();
        }}>{d.resolvida ? "Reabrir" : "Marcar resolvida"}</button>
      </div>
    </section>
  ));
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
        <section key={r.id} className={`${css.bloco} ${css.formulario}`}>
          <div>
            <label htmlFor={`nome-${r.id}`}>Nome do condomínio</label>
            <input id={`nome-${r.id}`} defaultValue={r.nome} onBlur={(e) => e.target.value.trim() && e.target.value !== r.nome && renomear(r.id, e.target.value.trim())} />
          </div>
          <div>
            <div className={css.codigo}><span>Código dos moradores</span><strong>{r.codigo}</strong></div>
            <p className={css.ajuda}>Troque o código se ele vazar para fora do condomínio. Quem já se cadastrou não é afetado.</p>
          </div>
          <button className={css.botaoContorno} onClick={() => novoCodigo(r.id)}>Gerar novo código</button>
        </section>
      ))}
      <section className={`${css.bloco} ${css.formulario}`}>
        <h2>Pix para receber dos profissionais</h2>
        <div><label htmlFor="pix-chave">Chave Pix</label><input id="pix-chave" value={pix.chave} onChange={(e) => setPix({ ...pix, chave: e.target.value })} placeholder="E-mail, celular ou chave aleatória" /></div>
        <div><label htmlFor="pix-nome">Nome do titular</label><input id="pix-nome" value={pix.nome} onChange={(e) => setPix({ ...pix, nome: e.target.value })} /></div>
        <button className={css.botao} onClick={salvarPix}>Salvar Pix</button>
      </section>
    </>
  );
}
