"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { adicionarAoCalendario } from "@/lib/calendario";
import { estadoPush } from "@/lib/push";
import { useAuth } from "@/components/Auth";
import { AtivarAvisos, Sino } from "@/components/Avisos";
import { Carregando, Etiqueta, Folha, STATUS_ENCOMENDA, STATUS_RESERVA, Vazio } from "@/components/UI";
import { Marca } from "@/components/Icones";
import { dataCurta, dataSP, dinheiro, diaLongo, hora, instante, somarDias } from "@/lib/formatos";
import type { Encomenda, Reserva } from "@/lib/tipos";

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

type Viz = { nome: string; torre: string | null; apto: string | null } | null;
type R = Reserva & { servico: { nome: string } | null; vizinho: Viz };
type E = Encomenda & { produto: { nome: string } | null; vizinho: Viz };
type Prof = { plano: string; teste_ate: string; oculto: boolean; bio: string | null; formas_pagamento: string[] };
type Tem = { servicos: boolean; horarios: boolean; fotos: boolean; avisos: boolean };
type Ficha = { vizinhoId: string; nome: string; torre: string | null; apto: string | null; visitas: number | null; ultima: string | null; texto: string; salvo: boolean };

export function Agenda() {
  const { perfil } = useAuth();
  const router = useRouter();
  const [reservas, setReservas] = useState<R[] | null>(null);
  const [encomendas, setEncomendas] = useState<E[]>([]);
  const [prof, setProf] = useState<Prof | null>(null);
  const [tem, setTem] = useState<Tem>({ servicos: true, horarios: true, fotos: true, avisos: true });
  const [orcamentos, setOrcamentos] = useState(0);
  const [espera, setEspera] = useState(0);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [confirmar, setConfirmar] = useState<{ titulo: string; texto?: string; acao: () => PromiseLike<{ error: unknown }>; ok: string } | null>(null);
  const [precoEnc, setPrecoEnc] = useState<{ e: E; valor: string } | null>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);

  const carregar = useCallback(async () => {
    if (!perfil) return;
    const sb = supabase();
    const viz = "vizinho:profiles!reservas_vizinho_id_fkey(nome, torre, apto)";
    const desde = instante(somarDias(dataSP(), -2), "00:00").toISOString();
    const [r, e, p, s, d, f, ped, prop, le, push] = await Promise.all([
      sb.from("reservas").select(`*, servico:servicos(nome), ${viz}`).eq("profissional_id", perfil.id)
        .gte("inicio", desde).in("status", ["pendente", "confirmada"]).order("inicio"),
      sb.from("encomendas").select("*, produto:produtos_encomenda(nome), vizinho:profiles!encomendas_vizinho_id_fkey(nome, torre, apto)")
        .eq("profissional_id", perfil.id).in("status", ["solicitada", "aceita"]).order("data_entrega"),
      sb.from("profissionais").select("plano, teste_ate, oculto, bio, formas_pagamento").eq("id", perfil.id).single(),
      sb.from("servicos").select("id", { count: "exact", head: true }).eq("profissional_id", perfil.id),
      sb.from("disponibilidade").select("id", { count: "exact", head: true }).eq("profissional_id", perfil.id),
      sb.from("fotos_profissional").select("id", { count: "exact", head: true }).eq("profissional_id", perfil.id),
      sb.from("pedidos").select("id").eq("status", "aberto").gt("expira_em", new Date().toISOString()),
      sb.from("propostas").select("pedido_id").eq("profissional_id", perfil.id),
      sb.from("lista_espera").select("id", { count: "exact", head: true }).eq("profissional_id", perfil.id).is("avisado_em", null).gte("data", dataSP()),
      estadoPush().catch(() => "indisponivel"),
    ]);
    setReservas((r.data as unknown as R[]) ?? []);
    setEncomendas((e.data as unknown as E[]) ?? []);
    setProf(p.data as Prof);
    // Se o admin ainda não ativou as notificações, esse passo não conta
    setTem({ servicos: (s.count ?? 0) > 0, horarios: (d.count ?? 0) > 0, fotos: (f.count ?? 0) > 0, avisos: push === "ligado" || push === "nao-configurado" });
    const respondidos = new Set((prop.data ?? []).map((x) => x.pedido_id as string));
    setOrcamentos((ped.data ?? []).filter((x) => !respondidos.has(x.id as string)).length);
    setEspera(le.count ?? 0);
  }, [perfil]);

  useEffect(() => {
    carregar();
    const sb = supabase();
    const canal = sb.channel("agenda")
      .on("postgres_changes", { event: "*", schema: "public", table: "reservas" }, () => carregar())
      .on("postgres_changes", { event: "*", schema: "public", table: "encomendas" }, () => carregar())
      .subscribe();
    return () => { sb.removeChannel(canal); };
  }, [carregar]);

  async function rodar(fn: () => PromiseLike<{ error: unknown }>, ok: string) {
    setMsg(null);
    const { error } = await fn();
    setConfirmar(null); setPrecoEnc(null);
    if (error) setMsg({ tipo: "erro", texto: mensagemErro(error) });
    else { setMsg({ tipo: "ok", texto: ok }); carregar(); }
  }

  async function conversar(vizinhoId: string) {
    if (!perfil) return;
    try { router.push(`/mensagens/${await abrirConversa(vizinhoId, perfil.id)}`); }
    catch (e) { setMsg({ tipo: "erro", texto: mensagemErro(e) }); }
  }

  async function abrirFicha(vizinhoId: string, v: Viz) {
    if (!perfil) return;
    setFicha({ vizinhoId, nome: v?.nome ?? "Cliente", torre: v?.torre ?? null, apto: v?.apto ?? null, visitas: null, ultima: null, texto: "", salvo: false });
    const sb = supabase();
    const [n, r, e] = await Promise.all([
      sb.from("notas_cliente").select("texto").eq("profissional_id", perfil.id).eq("vizinho_id", vizinhoId).maybeSingle(),
      sb.from("reservas").select("inicio").eq("profissional_id", perfil.id).eq("vizinho_id", vizinhoId).eq("status", "concluida").order("inicio", { ascending: false }),
      sb.from("encomendas").select("data_entrega").eq("profissional_id", perfil.id).eq("vizinho_id", vizinhoId).eq("status", "entregue"),
    ]);
    setFicha((f) => f && f.vizinhoId === vizinhoId ? {
      ...f, texto: n.data?.texto ?? "", visitas: (r.data?.length ?? 0) + (e.data?.length ?? 0), ultima: r.data?.[0]?.inicio ?? null,
    } : f);
  }

  async function salvarFicha() {
    if (!ficha || !perfil) return;
    const { error } = await supabase().from("notas_cliente").upsert({
      profissional_id: perfil.id, vizinho_id: ficha.vizinhoId, texto: ficha.texto.trim(), updated_at: new Date().toISOString(),
    });
    if (error) setMsg({ tipo: "erro", texto: mensagemErro(error) });
    else setFicha({ ...ficha, salvo: true });
  }

  if (reservas === null) return <Carregando />;

  const agora = Date.now();
  const pendentes = reservas.filter((r) => r.status === "pendente");
  const confirmadas = reservas.filter((r) => r.status === "confirmada");
  const porDia: Record<string, R[]> = {};
  for (const r of confirmadas) (porDia[dataSP(new Date(r.inicio))] ??= []).push(r);
  const hoje = dataSP();
  const testeAte = prof ? instante(prof.teste_ate, "12:00") : null;
  const emTeste = prof ? prof.teste_ate >= hoje : false;

  // Perfil completo vende mais: lista do que falta
  const passos = [
    { feito: !!perfil?.foto_url, texto: "Foto de perfil", link: "/perfil" },
    { feito: tem.servicos, texto: "Serviços e preços", link: "/servicos" },
    { feito: tem.horarios, texto: "Horários de atendimento", link: "/horarios" },
    { feito: !!prof?.bio, texto: "Descrição sobre você", link: "/perfil" },
    { feito: tem.fotos, texto: "Fotos dos seus trabalhos", link: "/perfil" },
    { feito: (prof?.formas_pagamento?.length ?? 0) > 0, texto: "Formas de pagamento", link: "/perfil" },
    { feito: tem.avisos, texto: "Avisos no celular", link: "/perfil#avisos" },
  ];
  const feitos = passos.filter((p) => p.feito).length;

  const ClienteLink = ({ id, v }: { id: string; v: Viz }) => (
    <button className="link-pequeno" style={{ color: "var(--texto)", fontSize: 16 }} onClick={() => abrirFicha(id, v)}>
      {v?.nome} <span className="suave">· ficha</span>
    </button>
  );

  return (
    <>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <div style={{ flex: "none" }}><Marca /></div>
        <Sino />
      </div>
      <h1>Olá, {perfil?.nome.split(" ")[0]}!</h1>

      {prof?.oculto && <div className="aviso aviso-erro">Seu perfil está oculto pela equipe do Cerquita. Fale com a gente.</div>}
      {prof && emTeste && testeAte && (
        <div className="aviso aviso-info">Período grátis até <strong>{dataCurta(testeAte)}</strong>. <Link href="/perfil#plano">Escolher plano</Link></div>
      )}
      {prof && !emTeste && prof.plano === "teste" && (
        <div className="aviso aviso-erro">Seu período grátis acabou. <Link href="/perfil#plano">Escolha Flex ou Pro</Link> para continuar recebendo clientes.</div>
      )}
      {msg && <div className={"aviso " + (msg.tipo === "ok" ? "aviso-ok" : "aviso-erro")}>{msg.texto}</div>}

      <AtivarAvisos />

      {feitos < passos.length && (
        <div className="cartao pilha">
          <div className="linha" style={{ justifyContent: "space-between" }}>
            <h2 style={{ flex: "none" }}>Seu perfil</h2>
            <strong style={{ flex: "none", color: "var(--petroleo)" }}>{feitos} de {passos.length}</strong>
          </div>
          <div className="progresso"><div style={{ width: `${(feitos / passos.length) * 100}%` }} /></div>
          {(!tem.servicos || !tem.horarios) && <p className="suave">Os moradores só conseguem reservar quando você tem serviços e horários.</p>}
          <div className="checklist">
            {passos.map((p) => p.feito
              ? <span key={p.texto} className="checklist-item feito"><span className="check">✓</span>{p.texto}</span>
              : <Link key={p.texto} href={p.link} className="checklist-item"><span className="check" />{p.texto} →</Link>)}
          </div>
        </div>
      )}

      {orcamentos > 0 && (
        <Link href="/orcamentos" className="cartao chamada" style={{ padding: 14, color: "inherit", borderColor: "var(--terracota)" }}>
          <span className="chamada-icone">📝</span>
          <div className="item-corpo">
            <strong>{orcamentos === 1 ? "1 pedido de orçamento" : `${orcamentos} pedidos de orçamento`} esperando proposta</strong>
            <span className="suave">Moradores do condomínio precisando de alguém da sua área.</span>
          </div>
          <span className="preco" style={{ flex: "none" }}>→</span>
        </Link>
      )}
      {espera > 0 && (
        <Link href="/horarios" className="cartao chamada chamada-petroleo" style={{ padding: 14, color: "inherit" }}>
          <span className="chamada-icone">⏰</span>
          <div className="item-corpo">
            <strong>{espera === 1 ? "1 vizinho" : `${espera} vizinhos`} na lista de espera</strong>
            <span className="suave">Seus dias estão lotados. Abrir mais horários?</span>
          </div>
          <span className="preco" style={{ flex: "none", color: "var(--petroleo)" }}>→</span>
        </Link>
      )}

      {(pendentes.length > 0 || encomendas.some((e) => e.status === "solicitada")) && (
        <div className="secao">
          <span className="secao-titulo">Pedidos para responder</span>
          {pendentes.map((r) => (
            <div key={r.id} className="cartao pilha" style={{ padding: 14, gap: 8, borderColor: "var(--terracota)" }}>
              <div className="linha" style={{ justifyContent: "space-between" }}>
                <strong style={{ flex: "none" }}>{r.servico?.nome}</strong>
                <span className="preco" style={{ flex: "none" }}>{dinheiro(r.preco)}</span>
              </div>
              <span>{maiuscula(diaLongo(r.inicio))} às <strong>{hora(r.inicio)}</strong>{r.grupo_recorrencia && <span className="etiqueta" style={{ marginLeft: 6 }}>↻ Repete</span>}</span>
              <span className="suave"><ClienteLink id={r.vizinho_id} v={r.vizinho} /> · Torre {r.torre}, apto {r.apto}</span>
              {r.observacoes && <span className="suave">“{r.observacoes}”</span>}
              <div className="acoes">
                <button className="botao botao-verde" onClick={() => rodar(() => supabase().rpc("responder_reserva", { p_id: r.id, p_aceitar: true }), "Reserva confirmada.")}>Aceitar</button>
                <button className="botao botao-perigo" onClick={() => rodar(() => supabase().rpc("responder_reserva", { p_id: r.id, p_aceitar: false }), "Reserva recusada.")}>Recusar</button>
              </div>
            </div>
          ))}
          {encomendas.filter((e) => e.status === "solicitada").map((e) => (
            <div key={e.id} className="cartao pilha" style={{ padding: 14, gap: 8, borderColor: "var(--terracota)" }}>
              <div className="linha" style={{ justifyContent: "space-between" }}>
                <strong style={{ flex: "none" }}>Encomenda: {e.produto?.nome}</strong>
                {e.preco != null && <span className="preco" style={{ flex: "none" }}>{dinheiro(e.preco)}</span>}
              </div>
              <span>Entrega: <strong>{dataCurta(instante(e.data_entrega, "12:00"))}</strong></span>
              <span className="suave"><ClienteLink id={e.vizinho_id} v={e.vizinho} /> · Torre {e.vizinho?.torre}, apto {e.vizinho?.apto}</span>
              {e.detalhes && <span className="suave" style={{ whiteSpace: "pre-wrap" }}>{e.detalhes}</span>}
              <div className="acoes">
                <button className="botao botao-verde" onClick={() => setPrecoEnc({ e, valor: String(e.preco ?? "") })}>Aceitar</button>
                <button className="botao botao-perigo" onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "recusada" }), "Encomenda recusada.")}>Recusar</button>
                <button className="botao botao-secundario" onClick={() => conversar(e.vizinho_id)}>Mensagem</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="secao">
        <span className="secao-titulo">Agenda</span>
        {Object.keys(porDia).length === 0 ? <Vazio titulo="Nenhum atendimento confirmado" texto="Quando você aceitar um pedido, ele aparece aqui." /> :
          Object.entries(porDia).map(([dia, lista]) => (
            <div key={dia} className="pilha" style={{ gap: 8 }}>
              <strong>{dia === hoje ? "Hoje" : dia === somarDias(hoje, 1) ? "Amanhã" : maiuscula(diaLongo(instante(dia, "12:00")))}</strong>
              {lista.map((r) => {
                const inicio = new Date(r.inicio).getTime();
                const comecou = inicio <= agora;
                const perto = inicio - agora < 24 * 3600_000;
                return (
                  <div key={r.id} className="cartao pilha" style={{ padding: 14, gap: 8 }}>
                    <div className="linha" style={{ justifyContent: "space-between" }}>
                      <strong style={{ flex: "none", fontSize: 20 }}>{hora(r.inicio)}</strong>
                      <span className="suave" style={{ flex: "none" }}>até {hora(r.fim)}</span>
                    </div>
                    <span><strong>{r.servico?.nome}</strong> · {dinheiro(r.preco)}</span>
                    <span><ClienteLink id={r.vizinho_id} v={r.vizinho} /> · <strong>Torre {r.torre}, apto {r.apto}</strong></span>
                    {r.observacoes && <span className="suave">“{r.observacoes}”</span>}
                    <div className="linha" style={{ gap: 6, justifyContent: "flex-start", flexWrap: "wrap" }}>
                      <span style={{ flex: "none" }}>
                        {r.confirmada_vizinho_em ? <span className="etiqueta verde">Cliente confirmou presença</span>
                          : perto && !comecou ? <span className="etiqueta amarela">Cliente ainda não confirmou</span>
                          : <Etiqueta mapa={STATUS_RESERVA} status={r.status} />}
                      </span>
                      {r.grupo_recorrencia && <span className="etiqueta" style={{ flex: "none" }}>↻ Repete</span>}
                    </div>
                    <div className="acoes">
                      {comecou ? (
                        <>
                          <button className="botao botao-verde" onClick={() => rodar(() => supabase().rpc("finalizar_reserva", { p_id: r.id, p_status: "concluida" }), "Atendimento concluído.")}>Concluído</button>
                          <button className="botao botao-perigo" onClick={() => setConfirmar({ titulo: "O cliente não estava em casa?", texto: "Fica registrado como penalização para o cliente.", ok: "Registrado.", acao: () => supabase().rpc("finalizar_reserva", { p_id: r.id, p_status: "ausencia_cliente" }) })}>Cliente ausente</button>
                        </>
                      ) : (
                        <button className="botao botao-perigo" onClick={() => setConfirmar({
                          titulo: "Cancelar este atendimento?",
                          texto: inicio - agora < 12 * 3600_000 ? "Faltam menos de 12 horas: vai contar como penalização para você." : undefined,
                          ok: "Atendimento cancelado.", acao: () => supabase().rpc("cancelar_reserva", { p_id: r.id }),
                        })}>Cancelar</button>
                      )}
                      <button className="botao botao-secundario" onClick={() => conversar(r.vizinho_id)}>Mensagem</button>
                    </div>
                    {!comecou && (
                      <button className="link-pequeno" onClick={() => adicionarAoCalendario({
                        uid: r.id, titulo: `${r.servico?.nome} · ${r.vizinho?.nome ?? "cliente"}`, inicio: r.inicio, fim: r.fim,
                        descricao: "Atendimento pelo Cerquita", local: `Torre ${r.torre}, apto ${r.apto}`,
                      })}>📅 Adicionar ao calendário</button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
      </div>

      {encomendas.some((e) => e.status === "aceita") && (
        <div className="secao">
          <span className="secao-titulo">Encomendas aceitas</span>
          {encomendas.filter((e) => e.status === "aceita").map((e) => (
            <div key={e.id} className="cartao pilha" style={{ padding: 14, gap: 8 }}>
              <strong>{e.produto?.nome} {e.preco != null && <span className="preco">· {dinheiro(e.preco)}</span>}</strong>
              <span>Entrega: <strong>{dataCurta(instante(e.data_entrega, "12:00"))}</strong> · {e.vizinho?.nome}, torre {e.vizinho?.torre}, apto {e.vizinho?.apto}</span>
              {e.detalhes && <span className="suave" style={{ whiteSpace: "pre-wrap" }}>{e.detalhes}</span>}
              <div><Etiqueta mapa={STATUS_ENCOMENDA} status={e.status} /></div>
              <div className="acoes">
                <button className="botao botao-verde" onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "entregue" }), "Encomenda entregue.")}>Entregue</button>
                <button className="botao botao-perigo" onClick={() => setConfirmar({ titulo: "Cancelar esta encomenda?", ok: "Encomenda cancelada.", acao: () => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "cancelada" }) })}>Cancelar</button>
                <button className="botao botao-secundario" onClick={() => conversar(e.vizinho_id)}>Mensagem</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Folha aberta={!!confirmar} aoFechar={() => setConfirmar(null)}>
        {confirmar && (
          <>
            <h2>{confirmar.titulo}</h2>
            {confirmar.texto && <div className="aviso aviso-erro">{confirmar.texto}</div>}
            <button className="botao botao-perigo" onClick={() => rodar(confirmar.acao, confirmar.ok)}>Confirmar</button>
            <button className="botao botao-secundario" onClick={() => setConfirmar(null)}>Voltar</button>
          </>
        )}
      </Folha>
      <Folha aberta={!!precoEnc} aoFechar={() => setPrecoEnc(null)}>
        {precoEnc && (
          <>
            <h2>Aceitar encomenda</h2>
            <p className="suave">Confirme o preço final para o cliente.</p>
            <div className="campo">
              <label htmlFor="preco">Preço (R$)</label>
              <input id="preco" inputMode="decimal" value={precoEnc.valor} onChange={(ev) => setPrecoEnc({ ...precoEnc, valor: ev.target.value })} />
            </div>
            <button className="botao botao-verde" onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", {
              p_id: precoEnc.e.id, p_status: "aceita", p_preco: Number(precoEnc.valor.replace(",", ".")) || null,
            }), "Encomenda aceita.")}>Aceitar</button>
          </>
        )}
      </Folha>
      <Folha aberta={!!ficha} aoFechar={() => setFicha(null)}>
        {ficha && (
          <>
            <h2>{ficha.nome}</h2>
            <span className="suave">Torre {ficha.torre ?? "?"}, apto {ficha.apto ?? "?"}</span>
            <div className="numeros">
              <div className="numero"><strong>{ficha.visitas ?? "…"}</strong><span>atendimentos com você</span></div>
              <div className="numero"><strong style={{ fontSize: 18 }}>{ficha.ultima ? dataCurta(ficha.ultima) : "–"}</strong><span>último atendimento</span></div>
            </div>
            <div className="campo">
              <label htmlFor="ficha">Suas anotações (só você vê)</label>
              <textarea id="ficha" rows={4} maxLength={2000} value={ficha.texto} onChange={(e) => setFicha({ ...ficha, texto: e.target.value, salvo: false })}
                placeholder="Ex.: prefere esmalte claro, tem um cachorro, interfone com defeito…" />
            </div>
            {ficha.salvo && <div className="aviso aviso-ok">Anotação salva.</div>}
            <button className="botao" onClick={salvarFicha}>Salvar anotação</button>
            <button className="botao botao-secundario" onClick={() => { const v = ficha.vizinhoId; setFicha(null); conversar(v); }}>Mensagem</button>
          </>
        )}
      </Folha>
    </>
  );
}
