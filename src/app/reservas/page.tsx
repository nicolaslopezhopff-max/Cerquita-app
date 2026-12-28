"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { adicionarAoCalendario } from "@/lib/calendario";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Folha, I, STATUS_ENCOMENDA, STATUS_RESERVA } from "@/components/UI";
import css from "@/components/Telas.module.css";
import { dataCurta, dinheiro, hora, instante, quando } from "@/lib/formatos";
import type { Encomenda, Reserva } from "@/lib/tipos";

type Prof = { id: string; perfil: { nome: string; foto_url: string | null } };
type R = Reserva & { servico: { nome: string } | null; prof: Prof; avaliacoes: { id: string }[] };
type E = Encomenda & { produto: { nome: string } | null; prof: Prof; avaliacoes: { id: string }[] };
type Pedido = { id: string; titulo: string; status: string; created_at: string; expira_em: string; categoria: { nome: string; slug: string } | null; propostas: { id: string }[] };
type Aba = "proximas" | "encomendas" | "orcamentos" | "historico";
const ABAS: [Aba, string][] = [["proximas", "Próximas"], ["encomendas", "Encomendas"], ["orcamentos", "Orçamentos"], ["historico", "Histórico"]];
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

type Acao = { tipo: "cancelar"; r: R } | { tipo: "avaliar"; profId: string; reservaId?: string; encomendaId?: string; nome: string } | { tipo: "cancelar-enc"; e: E } | { tipo: "ausencia"; r: R };

function Nada({ titulo, texto }: { titulo: string; texto?: string }) {
  return <section className={`${css.bloco} ${css.vazio}`}><strong>{titulo}</strong>{texto && <p>{texto}</p>}</section>;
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

  function CartaoReserva({ r }: { r: R }) {
    const comecou = new Date(r.inicio).getTime() <= agora;
    const perto = new Date(r.inicio).getTime() - agora < 36 * 3600_000;
    const futura = ["pendente", "confirmada"].includes(r.status) && !comecou;
    const situacao = STATUS_RESERVA[r.status] ?? { rotulo: r.status, cor: "" };
    return (
      <section className={`${css.bloco} ${css.reserva}`}>
        <div className={css.situacao}>
          <strong className={css[situacao.cor]}>{r.cancelada_tarde ? "Cancelada em cima da hora" : situacao.rotulo}</strong>
          {r.status === "confirmada" && r.confirmada_vizinho_em && <span>Presença confirmada</span>}
          {r.grupo_recorrencia && <span>Repete</span>}
        </div>
        <div className={css.pedido}>
          <Avatar nome={r.prof.perfil.nome} foto={r.prof.perfil.foto_url} tamanho={56} />
          <div>
            <h2>{r.servico?.nome}</h2>
            <Link href={`/p/${r.prof.id}`} className={css.nomeProf}>{r.prof.perfil.nome}</Link>
            <div className={css.quando}><strong>{maiuscula(quando(r.inicio))}</strong> às {hora(r.inicio)}</div>
          </div>
          <div className={css.preco}><strong>{dinheiro(r.preco)}</strong></div>
        </div>
        {r.status === "confirmada" && !comecou && perto && !r.confirmada_vizinho_em && (
          <div className={css.pergunta}>
            Você vai estar em casa? Confirme para o profissional ficar tranquilo.
            <button className={css.botao} onClick={() => rodar(() => supabase().rpc("confirmar_presenca", { p_id: r.id }), "Presença confirmada.")}>Confirmar presença</button>
          </div>
        )}
        <div className={css.acoes}>
          {r.status === "concluida" && r.avaliacoes.length === 0 && (
            <button className={css.botao} onClick={() => setAcao({ tipo: "avaliar", profId: r.prof.id, reservaId: r.id, nome: r.prof.perfil.nome })}>Avaliar</button>
          )}
          {r.status === "concluida" && <Link href={`/reservar/${r.servico_id}`} className={css.botaoContorno}>Reservar de novo</Link>}
          {["pendente", "confirmada", "concluida"].includes(r.status) && (
            <button className={css.botaoContorno} onClick={async () => perfil && router.push(`/mensagens/${await abrirConversa(perfil.id, r.prof.id)}`)}>Mensagem</button>
          )}
          {futura && new Date(r.inicio).getTime() - agora > 12 * 3600_000 && (
            <Link href={`/reservar/${r.servico_id}?remarcar=${r.id}`} className={css.botaoContorno}>Remarcar</Link>
          )}
          {futura && <button className={`${css.botaoContorno} ${css.perigo}`} onClick={() => setAcao({ tipo: "cancelar", r })}>Cancelar</button>}
          {r.status === "confirmada" && comecou && (
            <button className={css.botaoContorno} onClick={() => setAcao({ tipo: "ausencia", r })}>O profissional não veio</button>
          )}
        </div>
        {r.status === "confirmada" && !comecou && (
          <button className={css.linkIcone} onClick={() => adicionarAoCalendario({
            uid: r.id, titulo: `${r.servico?.nome} com ${r.prof.perfil.nome}`, inicio: r.inicio, fim: r.fim,
            descricao: "Reservado pelo Cerquita", local: `Torre ${r.torre}, apto ${r.apto}`,
          })}>{I.calendario} Adicionar ao calendário</button>
        )}
      </section>
    );
  }

  function CartaoEncomenda({ e }: { e: E }) {
    const situacao = STATUS_ENCOMENDA[e.status] ?? { rotulo: e.status, cor: "" };
    return (
      <section className={`${css.bloco} ${css.reserva}`}>
        <div className={css.situacao}><strong className={css[situacao.cor]}>{situacao.rotulo}</strong></div>
        <div className={css.pedido}>
          <Avatar nome={e.prof.perfil.nome} foto={e.prof.perfil.foto_url} tamanho={56} />
          <div>
            <h2>{e.produto?.nome ?? "Encomenda"}</h2>
            <Link href={`/p/${e.prof.id}`} className={css.nomeProf}>{e.prof.perfil.nome}</Link>
            <div className={css.quando}>Entrega em <strong>{dataCurta(instante(e.data_entrega, "12:00"))}</strong></div>
          </div>
          {e.preco != null && <div className={css.preco}><strong>{dinheiro(e.preco)}</strong></div>}
        </div>
        {e.detalhes && <div className={css.detalhes}>{e.detalhes}</div>}
        <div className={css.acoes}>
          {e.status === "entregue" && e.avaliacoes.length === 0 && (
            <button className={css.botao} onClick={() => setAcao({ tipo: "avaliar", profId: e.prof.id, encomendaId: e.id, nome: e.prof.perfil.nome })}>Avaliar</button>
          )}
          {e.status === "entregue" && e.produto_id && <Link href={`/encomendar/${e.produto_id}`} className={css.botaoContorno}>Pedir de novo</Link>}
          <button className={css.botaoContorno} onClick={async () => perfil && router.push(`/mensagens/${await abrirConversa(perfil.id, e.prof.id)}`)}>Mensagem</button>
          {["solicitada", "aceita"].includes(e.status) && <button className={`${css.botaoContorno} ${css.perigo}`} onClick={() => setAcao({ tipo: "cancelar-enc", e })}>Cancelar</button>}
        </div>
      </section>
    );
  }

  const statusPedido = (p: Pedido) =>
    p.status === "aberto" && new Date(p.expira_em).getTime() < agora ? { rotulo: "Expirado", cor: "" }
      : p.status === "aberto" ? { rotulo: "Recebendo propostas", cor: "amarela" }
      : p.status === "contratado" ? { rotulo: "Contratado", cor: "verde" } : { rotulo: "Cancelado", cor: "" };

  return (
    <Casca>
      <div className={css.tela}>
        <div className={`${css.barraPerfil} ${css.barraTitulo}`}><h1>Minhas reservas</h1></div>
        <div className={`${css.bloco} ${css.abas} ${css.quatro}`}>
          {ABAS.map(([id, rotulo]) => <button key={id} aria-pressed={aba === id} onClick={() => setAba(id)}>{rotulo}</button>)}
        </div>
        {msg && <div className={`aviso ${msg.tipo === "ok" ? "aviso-ok" : "aviso-erro"} ${css.recado}`} role="status">{msg.texto}</div>}

        {reservas === null ? <Carregando /> : (
          <>
            {aba === "proximas" && (proximas.length ? proximas.map((r) => <CartaoReserva key={r.id} r={r} />)
              : <Nada titulo="Nenhuma reserva marcada" texto="Encontre um profissional na aba Buscar." />)}
            {aba === "historico" && (historico.length ? historico.map((r) => <CartaoReserva key={r.id} r={r} />)
              : <Nada titulo="Seu histórico aparece aqui" />)}
            {aba === "encomendas" && (encomendas.length ? [...encomendas].reverse().map((e) => <CartaoEncomenda key={e.id} e={e} />)
              : <Nada titulo="Nenhuma encomenda" texto="Bolos, doces e comida por encomenda aparecem aqui." />)}
            {aba === "orcamentos" && (
              <>
                <section className={`${css.bloco} ${css.pedir}`}>
                  <div><strong>Precisa de algo diferente?</strong>Descreva o serviço e receba propostas.</div>
                  <Link href="/orcamentos/novo" className={css.botao}>Pedir orçamento</Link>
                </section>
                {pedidos.length === 0 ? (
                  <Nada titulo="Nenhum pedido de orçamento" texto="Descreva um serviço (ex.: instalar um chuveiro, bolo para 40 pessoas) e receba propostas dos profissionais do condomínio." />
                ) : (
                  <section className={css.bloco}>
                    <ul className={css.linhas}>
                      {pedidos.map((p) => {
                        const s = statusPedido(p);
                        return (
                          <li key={p.id} className={css.orcamento}>
                            <Link href={`/orcamentos/${p.id}`}>
                              <span className={`${css.estado} ${css[s.cor] ?? ""}`}>{s.rotulo}</span>
                              <h3>{p.titulo}</h3>
                              {p.categoria && <p>{p.categoria.nome}</p>}
                              <p>{p.propostas.length === 1 ? "1 proposta" : `${p.propostas.length} propostas`}, pedido em {dataCurta(p.created_at)}</p>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </>
            )}
          </>
        )}

        <Folha aberta={acao?.tipo === "cancelar"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "cancelar" && (
            <>
              <h2>Cancelar reserva?</h2>
              <p>{acao.r.servico?.nome}, {quando(acao.r.inicio).toLowerCase()} às {hora(acao.r.inicio)}</p>
              {tarde(acao.r) && <div className="aviso aviso-erro">Faltam menos de 12 horas. O cancelamento vai contar como penalização.</div>}
              <div className={css.folhaBotoes}>
                <button className={`${css.botao} ${css.perigoCheio}`} onClick={() => rodar(() => supabase().rpc("cancelar_reserva", { p_id: acao.r.id }), "Reserva cancelada.")}>Sim, cancelar</button>
                <button className={css.botaoContorno} onClick={() => setAcao(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
        <Folha aberta={acao?.tipo === "cancelar-enc"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "cancelar-enc" && (
            <>
              <h2>Cancelar encomenda?</h2>
              <div className={css.folhaBotoes}>
                <button className={`${css.botao} ${css.perigoCheio}`} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: acao.e.id, p_status: "cancelada" }), "Encomenda cancelada.")}>Sim, cancelar</button>
                <button className={css.botaoContorno} onClick={() => setAcao(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
        <Folha aberta={acao?.tipo === "ausencia"} aoFechar={() => setAcao(null)}>
          {acao?.tipo === "ausencia" && (
            <>
              <h2>O profissional não apareceu?</h2>
              <p className="suave">Isso fica registrado como penalização para o profissional. Use só se ele realmente não veio.</p>
              <div className={css.folhaBotoes}>
                <button className={`${css.botao} ${css.perigoCheio}`} onClick={() => rodar(() => supabase().rpc("finalizar_reserva", { p_id: acao.r.id, p_status: "ausencia_profissional" }), "Registrado. Sentimos muito pelo transtorno.")}>Confirmar</button>
                <button className={css.botaoContorno} onClick={() => setAcao(null)}>Voltar</button>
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
              <div className={css.folhaBotoes}><button className={css.botao} disabled={!nota} onClick={enviarAvaliacao}>Enviar avaliação</button></div>
            </>
          )}
        </Folha>
      </div>
    </Casca>
  );
}
