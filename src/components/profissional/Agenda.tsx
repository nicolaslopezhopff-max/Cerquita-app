"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { abrirConversa } from "@/lib/conversa";
import { adicionarAoCalendario } from "@/lib/calendario";
import { estadoPush } from "@/lib/push";
import { useAuth } from "@/components/Auth";
import { AtivarAvisos, Sino } from "@/components/Avisos";
import { Carregando, Folha, I } from "@/components/UI";
import { IconeMarca } from "@/components/Icones";
import { Recado, type Msg } from "@/components/Recado";
import css from "@/components/Visual.module.css";
import { plural } from "@/lib/estatisticas";
import { dataCurta, dataSP, diaLongo, hora, instante, precoCurto, somarDias } from "@/lib/formatos";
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
  const [msg, setMsg] = useState<Msg>(null);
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

  const cabecalho = (
    <>
      <div className={css.barra}><div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div><Sino claro /></div>
      <header className={`${css.topo} ${css.soTitulo}`}><h1>Olá, {perfil?.nome.split(" ")[0]}</h1></header>
    </>
  );

  if (reservas === null) return <div className={css.tela}>{cabecalho}<Carregando /></div>;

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
  const faltam = passos.filter((p) => !p.feito);
  const solicitadas = encomendas.filter((e) => e.status === "solicitada");
  const aceitas = encomendas.filter((e) => e.status === "aceita");

  const cliente = (id: string, v: Viz) => (
    <button className={css.cliente} onClick={() => abrirFicha(id, v)}><strong>{v?.nome}</strong><span>Ver ficha</span></button>
  );

  return (
    <div className={css.tela}>
      {cabecalho}
      <Recado msg={msg} setMsg={setMsg} />

      {prof?.oculto && <div className="aviso aviso-erro">Seu perfil está oculto pela equipe do Cerquita. Fale com a gente.</div>}

      {(prof?.plano === "teste" || emTeste || orcamentos > 0 || espera > 0) && (
        <ul className={css.grupo}>
          {(prof?.plano === "teste" || emTeste) && (
            <li>
              <Link href="/perfil#plano" className={css.linha}>
                {I.cartao}
                {emTeste && testeAte
                  ? <div><h3>Período grátis até {dataCurta(testeAte)}</h3><p>Escolher plano</p></div>
                  : <div><h3>Seu período grátis acabou</h3><p>Escolha Flex ou Pro para continuar recebendo clientes.</p></div>}
                {I.seta}
              </Link>
            </li>
          )}
          {orcamentos > 0 && (
            <li>
              <Link href="/orcamentos" className={css.linha}>
                {I.lista}
                <div><h3>{plural(orcamentos, "pedido de orçamento", "pedidos de orçamento")} esperando proposta</h3><p>Moradores precisando de alguém da sua área.</p></div>
                {I.seta}
              </Link>
            </li>
          )}
          {espera > 0 && (
            <li>
              <Link href="/horarios" className={css.linha}>
                {I.relogio}
                <div><h3>{plural(espera, "vizinho", "vizinhos")} na lista de espera</h3><p>Seus dias estão lotados. Abrir mais horários?</p></div>
                {I.seta}
              </Link>
            </li>
          )}
        </ul>
      )}

      {(pendentes.length > 0 || solicitadas.length > 0) && <div className={css.titulo}><h2>Pedidos para responder</h2></div>}
      {pendentes.map((r) => (
        <section key={r.id} className={`${css.reserva} ${css.atender}`}>
          <div className={css.cabeca}><h3>{r.servico?.nome}</h3><strong>{precoCurto(r.preco)}</strong></div>
          <p><b>{maiuscula(diaLongo(r.inicio))} às {hora(r.inicio)}</b></p>
          <p>Torre {r.torre}, apto {r.apto}{r.grupo_recorrencia && ", horário que se repete"}</p>
          {cliente(r.vizinho_id, r.vizinho)}
          {r.observacoes && <p className={css.obs}>“{r.observacoes}”</p>}
          <div className={css.lado}>
            <button className={css.claro} onClick={() => rodar(() => supabase().rpc("responder_reserva", { p_id: r.id, p_aceitar: false }), "Reserva recusada.")}>Recusar</button>
            <button className={css.cheio} onClick={() => rodar(() => supabase().rpc("responder_reserva", { p_id: r.id, p_aceitar: true }), "Reserva confirmada.")}>Aceitar</button>
          </div>
        </section>
      ))}
      {solicitadas.map((e) => (
        <section key={e.id} className={`${css.reserva} ${css.atender}`}>
          <div className={css.cabeca}><h3>Encomenda: {e.produto?.nome}</h3>{e.preco != null && <strong>{precoCurto(e.preco)}</strong>}</div>
          <p><b>Entrega em {dataCurta(instante(e.data_entrega, "12:00"))}</b></p>
          <p>Torre {e.vizinho?.torre}, apto {e.vizinho?.apto}</p>
          {cliente(e.vizinho_id, e.vizinho)}
          {e.detalhes && <p className={css.obs}>{e.detalhes}</p>}
          <div className={css.lado}>
            <button className={css.claro} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "recusada" }), "Encomenda recusada.")}>Recusar</button>
            <button className={css.cheio} onClick={() => setPrecoEnc({ e, valor: String(e.preco ?? "") })}>Aceitar</button>
          </div>
          <button className={css.discreto} onClick={() => conversar(e.vizinho_id)}>{I.chat} Enviar mensagem</button>
        </section>
      ))}

      <div className={css.titulo}><h2>Agenda</h2></div>
      {Object.keys(porDia).length === 0 ? (
        <section className={`${css.grupo} ${css.vazio}`}><strong>Nenhum atendimento confirmado</strong><p>Quando você aceitar um pedido, ele aparece aqui.</p></section>
      ) : Object.entries(porDia).map(([dia, lista]) => (
        <Fragment key={dia}>
          <h3 className={css.periodo}>{dia === hoje ? "Hoje" : dia === somarDias(hoje, 1) ? "Amanhã" : maiuscula(diaLongo(instante(dia, "12:00")))}</h3>
          <div className={css.grupo}>
            {lista.map((r) => {
              const inicio = new Date(r.inicio).getTime();
              const comecou = inicio <= agora;
              const perto = inicio - agora < 24 * 3600_000;
              return (
                <article key={r.id} className={css.atendimento}>
                  <div className={css.horaAgenda}><strong>{hora(r.inicio)}</strong>até {hora(r.fim)}</div>
                  <div className={css.atender}>
                    <div className={css.cabeca}><h4>{r.servico?.nome}</h4><strong>{precoCurto(r.preco)}</strong></div>
                    <p>Torre {r.torre}, apto {r.apto}{r.grupo_recorrencia && ", horário que se repete"}</p>
                    <div className={css.estado}>
                      {r.confirmada_vizinho_em ? <strong className={css.verde}>Cliente confirmou presença</strong>
                        : perto && !comecou ? <strong className={css.amarela}>Cliente ainda não confirmou</strong>
                        : <strong>Reserva confirmada</strong>}
                    </div>
                    {cliente(r.vizinho_id, r.vizinho)}
                    {r.observacoes && <p className={css.obs}>“{r.observacoes}”</p>}
                  </div>
                  <div className={css.lado}>
                    {comecou ? (
                      <>
                        <button className={`${css.claro} ${css.textoPerigo}`} onClick={() => setConfirmar({ titulo: "O cliente não estava em casa?", texto: "Fica registrado como penalização para o cliente.", ok: "Registrado.", acao: () => supabase().rpc("finalizar_reserva", { p_id: r.id, p_status: "ausencia_cliente" }) })}>Cliente ausente</button>
                        <button className={css.cheio} onClick={() => rodar(() => supabase().rpc("finalizar_reserva", { p_id: r.id, p_status: "concluida" }), "Atendimento concluído.")}>Concluído</button>
                      </>
                    ) : (
                      <>
                        <button className={`${css.claro} ${css.textoPerigo}`} onClick={() => setConfirmar({
                          titulo: "Cancelar este atendimento?",
                          texto: inicio - agora < 12 * 3600_000 ? "Faltam menos de 12 horas: vai contar como penalização para você." : undefined,
                          ok: "Atendimento cancelado.", acao: () => supabase().rpc("cancelar_reserva", { p_id: r.id }),
                        })}>Cancelar</button>
                        <button className={css.claro} onClick={() => conversar(r.vizinho_id)}>Mensagem</button>
                      </>
                    )}
                  </div>
                  {comecou ? (
                    <button className={css.discreto} onClick={() => conversar(r.vizinho_id)}>{I.chat} Enviar mensagem</button>
                  ) : (
                    <button className={css.discreto} onClick={() => adicionarAoCalendario({
                      uid: r.id, titulo: `${r.servico?.nome} · ${r.vizinho?.nome ?? "cliente"}`, inicio: r.inicio, fim: r.fim,
                      descricao: "Atendimento pelo Cerquita", local: `Torre ${r.torre}, apto ${r.apto}`,
                    })}>{I.calendario} Adicionar ao calendário</button>
                  )}
                </article>
              );
            })}
          </div>
        </Fragment>
      ))}

      {aceitas.length > 0 && <div className={css.titulo}><h2>Encomendas para entregar</h2></div>}
      {aceitas.map((e) => (
        <section key={e.id} className={`${css.reserva} ${css.atender}`}>
          <div className={css.cabeca}><h3>{e.produto?.nome}</h3>{e.preco != null && <strong>{precoCurto(e.preco)}</strong>}</div>
          <p><b>Entrega em {dataCurta(instante(e.data_entrega, "12:00"))}</b></p>
          <p>Torre {e.vizinho?.torre}, apto {e.vizinho?.apto}</p>
          {cliente(e.vizinho_id, e.vizinho)}
          {e.detalhes && <p className={css.obs}>{e.detalhes}</p>}
          <div className={css.lado}>
            <button className={`${css.claro} ${css.textoPerigo}`} onClick={() => setConfirmar({ titulo: "Cancelar esta encomenda?", ok: "Encomenda cancelada.", acao: () => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "cancelada" }) })}>Cancelar</button>
            <button className={css.cheio} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "entregue" }), "Encomenda entregue.")}>Entregue</button>
          </div>
          <button className={css.discreto} onClick={() => conversar(e.vizinho_id)}>{I.chat} Enviar mensagem</button>
        </section>
      ))}

      {faltam.length > 0 && (
        <>
          <div className={css.titulo}><h2>Complete seu perfil</h2><span>{passos.length - faltam.length} de {passos.length}</span></div>
          <ul className={css.grupo}>
            {faltam.map((p) => <li key={p.texto}><Link href={p.link} className={`${css.linha} ${css.pedido}`}>{p.texto}{I.seta}</Link></li>)}
          </ul>
          <p className={css.nota}>{!tem.servicos || !tem.horarios ? "Os moradores só conseguem reservar quando você tem serviços e horários." : "Perfis completos passam mais confiança aos moradores."}</p>
        </>
      )}

      <AtivarAvisos />

      <Folha aberta={!!confirmar} aoFechar={() => setConfirmar(null)}>
        {confirmar && (
          <>
            <h2>{confirmar.titulo}</h2>
            {confirmar.texto && <p>{confirmar.texto}</p>}
            <div className={css.botoes}>
              <button className={`${css.cheio} ${css.perigo}`} onClick={() => rodar(confirmar.acao, confirmar.ok)}>Confirmar</button>
              <button className={css.claro} onClick={() => setConfirmar(null)}>Voltar</button>
            </div>
          </>
        )}
      </Folha>
      <Folha aberta={!!precoEnc} aoFechar={() => setPrecoEnc(null)}>
        {precoEnc && (
          <>
            <h2>Aceitar encomenda</h2>
            <p>Confirme o preço final para o cliente.</p>
            <div>
              <label htmlFor="preco">Preço (R$)</label>
              <input id="preco" inputMode="decimal" value={precoEnc.valor} onChange={(ev) => setPrecoEnc({ ...precoEnc, valor: ev.target.value })} />
            </div>
            <div className={css.botoes}>
              <button className={css.cheio} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", {
                p_id: precoEnc.e.id, p_status: "aceita", p_preco: Number(precoEnc.valor.replace(",", ".")) || null,
              }), "Encomenda aceita.")}>Aceitar</button>
              <button className={css.claro} onClick={() => setPrecoEnc(null)}>Voltar</button>
            </div>
          </>
        )}
      </Folha>
      <Folha aberta={!!ficha} aoFechar={() => setFicha(null)}>
        {ficha && (
          <>
            <h2>{ficha.nome}</h2>
            <p>Torre {ficha.torre ?? "?"}, apto {ficha.apto ?? "?"}</p>
            <div className={`${css.grupo} ${css.numeros}`}>
              <div><strong>{ficha.visitas ?? "…"}</strong>{ficha.visitas === 1 ? "atendimento" : "atendimentos"} com você</div>
              <div><strong>{ficha.ultima ? dataCurta(ficha.ultima) : "–"}</strong>último atendimento</div>
            </div>
            <div>
              <label htmlFor="ficha">Suas anotações (só você vê)</label>
              <textarea id="ficha" rows={4} maxLength={2000} value={ficha.texto} onChange={(e) => setFicha({ ...ficha, texto: e.target.value, salvo: false })}
                placeholder="Ex.: prefere esmalte claro, tem um cachorro, interfone com defeito…" />
            </div>
            {ficha.salvo && <div className="aviso aviso-ok" role="status">Anotação salva.</div>}
            <div className={css.botoes}>
              <button className={css.cheio} onClick={salvarFicha}>Salvar anotação</button>
              <button className={css.claro} onClick={() => { const v = ficha.vizinhoId; setFicha(null); conversar(v); }}>Mensagem</button>
            </div>
          </>
        )}
      </Folha>
    </div>
  );
}
