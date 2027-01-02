"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { adicionarAoCalendario } from "@/lib/calendario";
import { IconeMarca } from "@/components/Icones";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Carregando, Casca, Folha, I, STATUS_ENCOMENDA, STATUS_RESERVA } from "@/components/UI";
import css from "@/components/Visual.module.css";
import { dataCurta, etiquetaDia, hora, instante, precoCurto, quando } from "@/lib/formatos";
import type { Encomenda, Reserva } from "@/lib/tipos";

type Prof = { id: string; perfil: { nome: string; foto_url: string | null } };
type R = Reserva & { servico: { nome: string } | null; prof: Prof; avaliacoes: { id: string }[] };
type E = Encomenda & { produto: { nome: string } | null; prof: Prof; avaliacoes: { id: string }[] };
type Pedido = { id: string; titulo: string; status: string; created_at: string; expira_em: string; categoria: { nome: string; slug: string } | null; propostas: { id: string }[] };
type Aba = "proximas" | "encomendas" | "orcamentos" | "historico";
const ABAS: [Aba, string][] = [["proximas", "Próximas"], ["encomendas", "Encomendas"], ["orcamentos", "Orçamentos"], ["historico", "Histórico"]];

function Dia({ iso }: { iso: string }) {
  const { rotulo, numero } = etiquetaDia(iso);
  return <span className={css.dia}><small>{rotulo}</small><b>{numero}</b></span>;
}

type Acao = { tipo: "menu"; r: R } | { tipo: "menu-enc"; e: E } | { tipo: "cancelar"; r: R } | { tipo: "avaliar"; profId: string; reservaId?: string; encomendaId?: string; nome: string } | { tipo: "cancelar-enc"; e: E } | { tipo: "ausencia"; r: R };

function Nada({ titulo, texto }: { titulo: string; texto?: string }) {
  return <section className={`${css.grupo} ${css.vazio}`}><strong>{titulo}</strong>{texto && <p>{texto}</p>}</section>;
}

export default function Reservas() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { perfil } = useAuth();
  const router = useRouter();
  const [aba, setAba] = useState<Aba>("proximas");
  const [reservas, setReservas] = useState<R[] | null>(null);
  const [encomendas, setEncomendas] = useState<E[]>([]);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [acao, setAcao] = useState<Acao | null>(null);
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState("");
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    if (perfil?.tipo === "profissional") router.replace("/inicio");
    const q = new URLSearchParams(window.location.search);
    const a = q.get("aba");
    if (a === "encomendas" || a === "orcamentos" || a === "historico") setAba(a);
    if (q.get("nova") && a === "encomendas") setMsg({ tipo: "ok", texto: "Encomenda enviada! Você será avisado quando o profissional responder." });
    else if (q.get("nova")) {
      const conf = q.get("conf") === "1";
      const rec = Number(q.get("rec") ?? 0);
      let texto = conf ? "Reserva confirmada! Ela já está na sua agenda." : "Pedido enviado! O profissional vai confirmar o horário.";
      if (rec) texto = `${rec} reservas ${conf ? "confirmadas" : "enviadas"} (repetição).` + (q.get("falhas") ? ` Não deu para reservar em ${q.get("falhas")}: o horário já estava ocupado.` : "");
      setMsg({ tipo: "ok", texto });
    }
  }, [perfil?.tipo, router]);

  const carregar = useCallback(async () => {
    if (!perfil) return;
    const sb = supabase();
    const prof = "prof:profissionais(id, perfil:profiles!profissionais_id_fkey(nome, foto_url))";
    // Filtra pelo morador: a conta de admin consegue ler tudo e veria as reservas de todos
    const [r, e, p] = await Promise.all([
      sb.from("reservas").select(`*, servico:servicos(nome), ${prof}, avaliacoes(id)`).eq("vizinho_id", perfil.id).order("inicio", { ascending: true }),
      sb.from("encomendas").select(`*, produto:produtos_encomenda(nome), ${prof}, avaliacoes(id)`).eq("vizinho_id", perfil.id).order("data_entrega", { ascending: true }),
      sb.from("pedidos").select("id, titulo, status, created_at, expira_em, categoria:categorias(nome, slug), propostas(id)").eq("vizinho_id", perfil.id).order("created_at", { ascending: false }),
    ]);
    setReservas((r.data as unknown as R[]) ?? []);
    setEncomendas((e.data as unknown as E[]) ?? []);
    setPedidos((p.data as unknown as Pedido[]) ?? []);
  }, [perfil]);
  useEffect(() => { carregar(); }, [carregar]);

  async function rodar(fn: () => PromiseLike<{ error: unknown }>, ok: string) {
    setMsg(null);
    const { error } = await fn();
    setAcao(null);
    if (error) setMsg({ tipo: "erro", texto: mensagemErro(error) });
    else { setMsg({ tipo: "ok", texto: ok }); carregar(); }
  }

  async function enviarAvaliacao() {
    if (acao?.tipo !== "avaliar" || !perfil || !nota) return;
    await rodar(() => supabase().from("avaliacoes").insert({
      vizinho_id: perfil.id, profissional_id: acao.profId, reserva_id: acao.reservaId ?? null,
      encomenda_id: acao.encomendaId ?? null, nota, comentario: comentario.trim() || null,
    }), "Obrigado pela avaliação!");
    setNota(0); setComentario("");
  }

  const agora = Date.now();
  const proximas = (reservas ?? []).filter((r) => ["pendente", "confirmada"].includes(r.status));
  const historico = (reservas ?? []).filter((r) => !["pendente", "confirmada"].includes(r.status)).reverse();
  const tarde = (r: R) => r.status === "confirmada" && new Date(r.inicio).getTime() - agora < 12 * 3600_000;

  // Funções, não componentes: assim o cartão não é recriado a cada toque e o foco volta para o botão
  function cartaoReserva(r: R) {
    const comecou = new Date(r.inicio).getTime() <= agora;
    const perto = new Date(r.inicio).getTime() - agora < 36 * 3600_000;
    const situacao = STATUS_RESERVA[r.status] ?? { rotulo: r.status, cor: "" };
    return (
      <section key={r.id} className={css.reserva}>
        <div className={css.resumo}>
          <Dia iso={r.inicio} />
          <div>
            <h3>{r.servico?.nome} às{"\u00a0"}{hora(r.inicio)}</h3>
            <p>com {r.prof.perfil.nome}, {precoCurto(r.preco)}</p>
            <div className={css.estado}>
              <strong className={css[situacao.cor]}>{r.cancelada_tarde ? "Cancelada em cima da hora" : situacao.rotulo}</strong>
              {r.status === "confirmada" && r.confirmada_vizinho_em && <span>Presença confirmada</span>}
              {r.grupo_recorrencia && <span>Repete</span>}
            </div>
          </div>
          <button aria-label={`Opções de ${r.servico?.nome}, ${quando(r.inicio)}`} onClick={() => setAcao({ tipo: "menu", r })}>{I.pontos}</button>
        </div>
        {r.status === "confirmada" && !comecou && perto && !r.confirmada_vizinho_em && (
          <button className={css.cheio} onClick={() => rodar(() => supabase().rpc("confirmar_presenca", { p_id: r.id }), "Presença confirmada.")}>Vou estar em casa</button>
        )}
        {r.status === "concluida" && (r.avaliacoes.length === 0
          ? <button className={css.cheio} onClick={() => setAcao({ tipo: "avaliar", profId: r.prof.id, reservaId: r.id, nome: r.prof.perfil.nome })}>Avaliar</button>
          : <Link href={`/reservar/${r.servico_id}`} className={css.claro}>Reservar de novo</Link>)}
      </section>
    );
  }

  function cartaoEncomenda(e: E) {
    const situacao = STATUS_ENCOMENDA[e.status] ?? { rotulo: e.status, cor: "" };
    const entrega = instante(e.data_entrega, "12:00").toISOString();
    return (
      <section key={e.id} className={css.reserva}>
        <div className={css.resumo}>
          <Dia iso={entrega} />
          <div>
            <h3>{e.produto?.nome ?? "Encomenda"}</h3>
            <p>com {e.prof.perfil.nome}{e.preco != null && `, ${precoCurto(e.preco)}`}</p>
            <p>Entrega em {dataCurta(entrega)}</p>
            <div className={css.estado}><strong className={css[situacao.cor]}>{situacao.rotulo}</strong></div>
          </div>
          <button aria-label={`Opções de ${e.produto?.nome ?? "Encomenda"}`} onClick={() => setAcao({ tipo: "menu-enc", e })}>{I.pontos}</button>
        </div>
        {e.detalhes && <div className={css.detalhes}>{e.detalhes}</div>}
        {e.status === "entregue" && (e.avaliacoes.length === 0
          ? <button className={css.cheio} onClick={() => setAcao({ tipo: "avaliar", profId: e.prof.id, encomendaId: e.id, nome: e.prof.perfil.nome })}>Avaliar</button>
          : e.produto_id && <Link href={`/encomendar/${e.produto_id}`} className={css.claro}>Pedir de novo</Link>)}
      </section>
    );
  }

  async function mensagem(profId: string) {
    if (!perfil) return;
    setAcao(null);
    router.push(`/mensagens/${await abrirConversa(perfil.id, profId)}`);
  }

  // Tudo o que não é a ação principal do cartão fica aqui. Fecha antes de sair: o Next guarda a tela como estava
  function opcoesProf(prof: Prof) {
    return (
      <>
        <li><button className={css.opcao} onClick={() => mensagem(prof.id)}>{I.chat} Enviar mensagem</button></li>
        <li><Link className={css.opcao} href={`/p/${prof.id}`} onClick={() => setAcao(null)}>{I.pessoa} Ver perfil de {prof.perfil.nome.split(" ")[0]}</Link></li>
      </>
    );
  }
  function opcoesReserva(r: R) {
    const falta = new Date(r.inicio).getTime() - agora;
    const futura = ["pendente", "confirmada"].includes(r.status) && falta > 0;
    return (
      <ul className={css.grupo}>
        {r.status === "concluida" && <li><Link className={css.opcao} href={`/reservar/${r.servico_id}`} onClick={() => setAcao(null)}>{I.repetir} Reservar de novo</Link></li>}
        {opcoesProf(r.prof)}
        {r.status === "confirmada" && futura && (
          <li><button className={css.opcao} onClick={() => {
            setAcao(null);
            adicionarAoCalendario({
              uid: r.id, titulo: `${r.servico?.nome} com ${r.prof.perfil.nome}`, inicio: r.inicio, fim: r.fim,
              descricao: "Reservado pelo Cerquita", local: `Torre ${r.torre}, apto ${r.apto}`,
            });
          }}>{I.calendario} Adicionar ao calendário</button></li>
        )}
        {futura && falta > 12 * 3600_000 && (
          <li><Link className={css.opcao} href={`/reservar/${r.servico_id}?remarcar=${r.id}`} onClick={() => setAcao(null)}>{I.relogio} Remarcar</Link></li>
        )}
        {futura && <li><button className={`${css.opcao} ${css.opcaoPerigo}`} onClick={() => setAcao({ tipo: "cancelar", r })}>{I.fechar} Cancelar reserva</button></li>}
        {r.status === "confirmada" && !futura && (
          <li><button className={`${css.opcao} ${css.opcaoPerigo}`} onClick={() => setAcao({ tipo: "ausencia", r })}>{I.alerta} O profissional não veio</button></li>
        )}
      </ul>
    );
  }

  const statusPedido = (p: Pedido) =>
    p.status === "aberto" && new Date(p.expira_em).getTime() < agora ? { rotulo: "Expirado", cor: "" }
      : p.status === "aberto" ? { rotulo: "Recebendo propostas", cor: "amarela" }
      : p.status === "contratado" ? { rotulo: "Contratado", cor: "verde" } : { rotulo: "Cancelado", cor: "" };

  return (
    <Casca>
      <div className={css.tela}>
        <div className={css.barra}><div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div></div>
        <header className={css.topo}>
          <h1>Reservas</h1>
          <div className={css.seletor}>
            {ABAS.map(([id, rotulo]) => <button key={id} aria-pressed={aba === id} onClick={() => setAba(id)}>{rotulo}</button>)}
          </div>
        </header>
        {msg && <div className={`aviso ${msg.tipo === "ok" ? "aviso-ok" : "aviso-erro"}`} role="status">{msg.texto}</div>}

        {reservas === null ? <Carregando /> : (
          <>
            {aba === "proximas" && (proximas.length ? proximas.map(cartaoReserva)
              : <Nada titulo="Nenhuma reserva marcada" texto="Encontre um profissional na aba Buscar." />)}
            {aba === "historico" && (historico.length ? historico.map(cartaoReserva)
              : <Nada titulo="Seu histórico aparece aqui" />)}
            {aba === "encomendas" && (encomendas.length ? [...encomendas].reverse().map(cartaoEncomenda)
              : <Nada titulo="Nenhuma encomenda" texto="Bolos, doces e comida por encomenda aparecem aqui." />)}
            {aba === "orcamentos" && (
              <>
                <div className={css.grupo}>
                  <Link href="/orcamentos/novo" className={css.linha}>
                    {I.lista}
                    <div>
                      <h3>Pedir orçamento</h3>
                      <p>Descreva o serviço e receba propostas</p>
                    </div>
                    {I.seta}
                  </Link>
                </div>
                {pedidos.length === 0 ? (
                  <Nada titulo="Nenhum pedido de orçamento" texto="Descreva um serviço (ex.: instalar um chuveiro, bolo para 40 pessoas) e receba propostas dos profissionais do condomínio." />
                ) : (
                  <ul className={css.grupo}>
                    {pedidos.map((p) => {
                      const s = statusPedido(p);
                      return (
                        <li key={p.id}>
                          <Link href={`/orcamentos/${p.id}`} className={`${css.linha} ${css.pedido}`}>
                            <div>
                              <h3>{p.titulo}</h3>
                              {p.categoria && <p>{p.categoria.nome}</p>}
                              <p>{p.propostas.length === 1 ? "1 proposta" : `${p.propostas.length} propostas`}, pedido em {dataCurta(p.created_at)}</p>
                              <div className={css.estado}><strong className={css[s.cor]}>{s.rotulo}</strong></div>
                            </div>
                            {I.seta}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </>
        )}

        <Folha aberta={acao?.tipo === "menu" || acao?.tipo === "menu-enc"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "menu" && (
            <>
              <h2>{acao.r.servico?.nome}</h2>
              <p>{quando(acao.r.inicio)} às {hora(acao.r.inicio)}, com {acao.r.prof.perfil.nome}</p>
              {opcoesReserva(acao.r)}
            </>
          )}
          {acao?.tipo === "menu-enc" && (
            <>
              <h2>{acao.e.produto?.nome ?? "Encomenda"}</h2>
              <p>Entrega em {dataCurta(instante(acao.e.data_entrega, "12:00"))}, com {acao.e.prof.perfil.nome}</p>
              <ul className={css.grupo}>
                {acao.e.status === "entregue" && acao.e.produto_id && (
                  <li><Link className={css.opcao} href={`/encomendar/${acao.e.produto_id}`} onClick={() => setAcao(null)}>{I.repetir} Pedir de novo</Link></li>
                )}
                {opcoesProf(acao.e.prof)}
                {["solicitada", "aceita"].includes(acao.e.status) && (
                  <li><button className={`${css.opcao} ${css.opcaoPerigo}`} onClick={() => setAcao({ tipo: "cancelar-enc", e: acao.e })}>{I.fechar} Cancelar encomenda</button></li>
                )}
              </ul>
            </>
          )}
          <button className={css.claro} onClick={() => setAcao(null)}>Fechar</button>
        </Folha>
        <Folha aberta={acao?.tipo === "cancelar"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "cancelar" && (
            <>
              <h2>Cancelar reserva?</h2>
              <p>{acao.r.servico?.nome}, {quando(acao.r.inicio).toLowerCase()} às {hora(acao.r.inicio)}</p>
              {tarde(acao.r) && <div className="aviso aviso-erro">Faltam menos de 12 horas. O cancelamento vai contar como penalização.</div>}
              <div className={css.botoes}>
                <button className={`${css.cheio} ${css.perigo}`} onClick={() => rodar(() => supabase().rpc("cancelar_reserva", { p_id: acao.r.id }), "Reserva cancelada.")}>Sim, cancelar</button>
                <button className={css.claro} onClick={() => setAcao(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
        <Folha aberta={acao?.tipo === "cancelar-enc"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "cancelar-enc" && (
            <>
              <h2>Cancelar encomenda?</h2>
              <div className={css.botoes}>
                <button className={`${css.cheio} ${css.perigo}`} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: acao.e.id, p_status: "cancelada" }), "Encomenda cancelada.")}>Sim, cancelar</button>
                <button className={css.claro} onClick={() => setAcao(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
        <Folha aberta={acao?.tipo === "ausencia"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "ausencia" && (
            <>
              <h2>O profissional não apareceu?</h2>
              <p>Isso fica registrado como penalização para o profissional. Use só se ele realmente não veio.</p>
              <div className={css.botoes}>
                <button className={`${css.cheio} ${css.perigo}`} onClick={() => rodar(() => supabase().rpc("finalizar_reserva", { p_id: acao.r.id, p_status: "ausencia_profissional" }), "Registrado. Sentimos muito pelo transtorno.")}>Confirmar</button>
                <button className={css.claro} onClick={() => setAcao(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
        <Folha aberta={acao?.tipo === "avaliar"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "avaliar" && (
            <>
              <h2>Como foi com {acao.nome.split(" ")[0]}?</h2>
              <div className="notas-input">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} className={n <= nota ? "ativa" : ""} onClick={() => setNota(n)} aria-label={`${n} estrelas`}>★</button>
                ))}
              </div>
              <textarea rows={3} placeholder="Conte como foi (opcional)" value={comentario} onChange={(e) => setComentario(e.target.value)} />
              <div className={css.botoes}><button className={css.cheio} disabled={!nota} onClick={enviarAvaliacao}>Enviar avaliação</button></div>
            </>
          )}
        </Folha>
      </div>
    </Casca>
  );
}
