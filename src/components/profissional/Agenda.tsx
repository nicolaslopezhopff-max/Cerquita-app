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
import { Carregando, Folha, I } from "@/components/UI";
import { IconeMarca, IconeVoltar } from "@/components/Icones";
import { Recado, type Msg } from "@/components/Recado";
import css from "@/components/Telas.module.css";
import { plural } from "@/lib/estatisticas";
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
    <header className={css.cabecalho}>
      <div className={css.barra}>
        <div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div>
        <Sino claro />
      </div>
      <h1 className={css.ola}>Olá, {perfil?.nome.split(" ")[0]}</h1>
    </header>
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
    <button className={css.cliente} onClick={() => abrirFicha(id, v)}>{v?.nome} <span>Ver ficha</span></button>
  );

  return (
    <div className={css.tela}>
      {cabecalho}
      <Recado msg={msg} setMsg={setMsg} />

      {(prof?.oculto || prof?.plano === "teste" || emTeste) && (
        <section className={css.bloco}>
          {prof?.oculto && <p className={`${css.informe} ${css.alerta}`}>Seu perfil está oculto pela equipe do Cerquita. Fale com a gente.</p>}
          {emTeste && testeAte
            ? <p className={css.informe}>Período grátis até <strong>{dataCurta(testeAte)}</strong>. <Link href="/perfil#plano" className={css.linkTexto}>Escolher plano</Link></p>
            : prof?.plano === "teste" && <p className={`${css.informe} ${css.alerta}`}>Seu período grátis acabou. <Link href="/perfil#plano" className={css.linkTexto}>Escolha Flex ou Pro</Link> para continuar recebendo clientes.</p>}
        </section>
      )}

      {(orcamentos > 0 || espera > 0) && (
        <section className={`${css.bloco} ${css.chamadas}`}>
          {orcamentos > 0 && (
            <Link href="/orcamentos">
              {I.lista}
              <span><strong>{plural(orcamentos, "pedido de orçamento", "pedidos de orçamento")} esperando proposta</strong>Moradores precisando de alguém da sua área.</span>
              <IconeVoltar />
            </Link>
          )}
          {espera > 0 && (
            <Link href="/horarios">
              {I.relogio}
              <span><strong>{plural(espera, "vizinho", "vizinhos")} na lista de espera</strong>Seus dias estão lotados. Abrir mais horários?</span>
              <IconeVoltar />
            </Link>
          )}
        </section>
      )}

      {(pendentes.length > 0 || solicitadas.length > 0) && <h2 className={css.tituloSolto}>Pedidos para responder</h2>}
      {pendentes.map((r) => (
        <section key={r.id} className={`${css.bloco} ${css.reserva}`}>
          <div className={css.servicoPreco}><h3>{r.servico?.nome}</h3><strong>{dinheiro(r.preco)}</strong></div>
          <div className={css.quando}>
            <p>{maiuscula(diaLongo(r.inicio))} às <strong>{hora(r.inicio)}</strong></p>
            {r.grupo_recorrencia && <p className={css.data}>Horário que se repete</p>}
            {cliente(r.vizinho_id, r.vizinho)}
            <p>Torre {r.torre}, apto {r.apto}</p>
          </div>
          {r.observacoes && <p className={css.detalhes}>“{r.observacoes}”</p>}
          <div className={css.acoes}>
            <button className={css.botao} onClick={() => rodar(() => supabase().rpc("responder_reserva", { p_id: r.id, p_aceitar: true }), "Reserva confirmada.")}>Aceitar</button>
            <button className={`${css.botaoContorno} ${css.perigo}`} onClick={() => rodar(() => supabase().rpc("responder_reserva", { p_id: r.id, p_aceitar: false }), "Reserva recusada.")}>Recusar</button>
          </div>
        </section>
      ))}
      {solicitadas.map((e) => (
        <section key={e.id} className={`${css.bloco} ${css.reserva}`}>
          <div className={css.servicoPreco}><h3>Encomenda: {e.produto?.nome}</h3>{e.preco != null && <strong>{dinheiro(e.preco)}</strong>}</div>
          <div className={css.quando}>
            <p>Entrega em <strong>{dataCurta(instante(e.data_entrega, "12:00"))}</strong></p>
            {cliente(e.vizinho_id, e.vizinho)}
            <p>Torre {e.vizinho?.torre}, apto {e.vizinho?.apto}</p>
          </div>
          {e.detalhes && <p className={css.detalhes}>{e.detalhes}</p>}
          <div className={css.acoes}>
            <button className={css.botao} onClick={() => setPrecoEnc({ e, valor: String(e.preco ?? "") })}>Aceitar</button>
            <button className={`${css.botaoContorno} ${css.perigo}`} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "recusada" }), "Encomenda recusada.")}>Recusar</button>
            <button className={css.botaoContorno} onClick={() => conversar(e.vizinho_id)}>Mensagem</button>
          </div>
        </section>
      ))}

      <h2 className={css.tituloSolto}>Agenda</h2>
      {Object.keys(porDia).length === 0 ? (
        <section className={`${css.bloco} ${css.vazio}`}><strong>Nenhum atendimento confirmado</strong><p>Quando você aceitar um pedido, ele aparece aqui.</p></section>
      ) : Object.entries(porDia).map(([dia, lista]) => (
        <section key={dia} className={css.bloco}>
          <h3 className={css.diaAgenda}>{dia === hoje ? "Hoje" : dia === somarDias(hoje, 1) ? "Amanhã" : maiuscula(diaLongo(instante(dia, "12:00")))}</h3>
          {lista.map((r) => {
            const inicio = new Date(r.inicio).getTime();
            const comecou = inicio <= agora;
            const perto = inicio - agora < 24 * 3600_000;
            return (
              <article key={r.id} className={css.atendimento}>
                <div className={css.horaAgenda}><strong>{hora(r.inicio)}</strong>até {hora(r.fim)}</div>
                <div className={css.quando}>
                  <div className={css.servicoPreco}><h4>{r.servico?.nome}</h4><strong>{dinheiro(r.preco)}</strong></div>
                  {cliente(r.vizinho_id, r.vizinho)}
                  <p>Torre {r.torre}, apto {r.apto}</p>
                  {r.observacoes && <p className={css.detalhes}>“{r.observacoes}”</p>}
                  {r.confirmada_vizinho_em ? <p className={`${css.estado} ${css.verde}`}>Cliente confirmou presença</p>
                    : perto && !comecou ? <p className={`${css.estado} ${css.amarela}`}>Cliente ainda não confirmou</p>
                    : <p className={css.estado}>Reserva confirmada</p>}
                  {r.grupo_recorrencia && <p className={css.data}>Horário que se repete</p>}
                </div>
                <div className={css.acoes}>
                  {comecou ? (
                    <>
                      <button className={css.botao} onClick={() => rodar(() => supabase().rpc("finalizar_reserva", { p_id: r.id, p_status: "concluida" }), "Atendimento concluído.")}>Concluído</button>
                      <button className={`${css.botaoContorno} ${css.perigo}`} onClick={() => setConfirmar({ titulo: "O cliente não estava em casa?", texto: "Fica registrado como penalização para o cliente.", ok: "Registrado.", acao: () => supabase().rpc("finalizar_reserva", { p_id: r.id, p_status: "ausencia_cliente" }) })}>Cliente ausente</button>
                    </>
                  ) : (
                    <button className={`${css.botaoContorno} ${css.perigo}`} onClick={() => setConfirmar({
                      titulo: "Cancelar este atendimento?",
                      texto: inicio - agora < 12 * 3600_000 ? "Faltam menos de 12 horas: vai contar como penalização para você." : undefined,
                      ok: "Atendimento cancelado.", acao: () => supabase().rpc("cancelar_reserva", { p_id: r.id }),
                    })}>Cancelar</button>
                  )}
                  <button className={css.botaoContorno} onClick={() => conversar(r.vizinho_id)}>Mensagem</button>
                </div>
                {!comecou && (
                  <button className={css.linkIcone} onClick={() => adicionarAoCalendario({
                    uid: r.id, titulo: `${r.servico?.nome} · ${r.vizinho?.nome ?? "cliente"}`, inicio: r.inicio, fim: r.fim,
                    descricao: "Atendimento pelo Cerquita", local: `Torre ${r.torre}, apto ${r.apto}`,
                  })}>{I.calendario} Adicionar ao calendário</button>
                )}
              </article>
            );
          })}
        </section>
      ))}

      {aceitas.length > 0 && <h2 className={css.tituloSolto}>Encomendas para entregar</h2>}
      {aceitas.map((e) => (
        <section key={e.id} className={`${css.bloco} ${css.reserva}`}>
          <div className={css.servicoPreco}><h3>{e.produto?.nome}</h3>{e.preco != null && <strong>{dinheiro(e.preco)}</strong>}</div>
          <div className={css.quando}>
            <p>Entrega em <strong>{dataCurta(instante(e.data_entrega, "12:00"))}</strong></p>
            {cliente(e.vizinho_id, e.vizinho)}
            <p>Torre {e.vizinho?.torre}, apto {e.vizinho?.apto}</p>
          </div>
          {e.detalhes && <p className={css.detalhes}>{e.detalhes}</p>}
          <div className={css.acoes}>
            <button className={css.botao} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "entregue" }), "Encomenda entregue.")}>Entregue</button>
            <button className={`${css.botaoContorno} ${css.perigo}`} onClick={() => setConfirmar({ titulo: "Cancelar esta encomenda?", ok: "Encomenda cancelada.", acao: () => supabase().rpc("atualizar_encomenda", { p_id: e.id, p_status: "cancelada" }) })}>Cancelar</button>
            <button className={css.botaoContorno} onClick={() => conversar(e.vizinho_id)}>Mensagem</button>
          </div>
        </section>
      ))}

      {faltam.length > 0 && (
        <section className={css.bloco}>
          <div className={css.titulo}><h2>Complete seu perfil</h2><span className={css.data}>{passos.length - faltam.length} de {passos.length}</span></div>
          <p className={css.falta}>{!tem.servicos || !tem.horarios ? "Os moradores só conseguem reservar quando você tem serviços e horários." : "Perfis completos passam mais confiança aos moradores."}</p>
          <ul className={`${css.linhas} ${css.passos}`}>
            {faltam.map((p) => <li key={p.texto}><Link href={p.link}>{p.texto}<IconeVoltar /></Link></li>)}
          </ul>
        </section>
      )}

      <AtivarAvisos />

      <Folha aberta={!!confirmar} aoFechar={() => setConfirmar(null)}>
        {confirmar && (
          <>
            <h2>{confirmar.titulo}</h2>
            {confirmar.texto && <p>{confirmar.texto}</p>}
            <div className={css.folhaBotoes}>
              <button className={`${css.botao} ${css.perigoCheio}`} onClick={() => rodar(confirmar.acao, confirmar.ok)}>Confirmar</button>
              <button className={css.botaoContorno} onClick={() => setConfirmar(null)}>Voltar</button>
            </div>
          </>
        )}
      </Folha>
      <Folha aberta={!!precoEnc} aoFechar={() => setPrecoEnc(null)}>
        {precoEnc && (
          <div className={`${css.formulario} ${css.naFolha}`}>
            <h2>Aceitar encomenda</h2>
            <p>Confirme o preço final para o cliente.</p>
            <div>
              <label htmlFor="preco">Preço (R$)</label>
              <input id="preco" inputMode="decimal" value={precoEnc.valor} onChange={(ev) => setPrecoEnc({ ...precoEnc, valor: ev.target.value })} />
            </div>
            <button className={css.botao} onClick={() => rodar(() => supabase().rpc("atualizar_encomenda", {
              p_id: precoEnc.e.id, p_status: "aceita", p_preco: Number(precoEnc.valor.replace(",", ".")) || null,
            }), "Encomenda aceita.")}>Aceitar</button>
          </div>
        )}
      </Folha>
      <Folha aberta={!!ficha} aoFechar={() => setFicha(null)}>
        {ficha && (
          <div className={`${css.formulario} ${css.naFolha}`}>
            <h2>{ficha.nome}</h2>
            <p>Torre {ficha.torre ?? "?"}, apto {ficha.apto ?? "?"}</p>
            <div className={css.numeros}>
              <div><strong>{ficha.visitas ?? "…"}</strong>{ficha.visitas === 1 ? "atendimento" : "atendimentos"} com você</div>
              <div><strong>{ficha.ultima ? dataCurta(ficha.ultima) : "–"}</strong>último atendimento</div>
            </div>
            <div>
              <label htmlFor="ficha">Suas anotações (só você vê)</label>
              <textarea id="ficha" rows={4} maxLength={2000} value={ficha.texto} onChange={(e) => setFicha({ ...ficha, texto: e.target.value, salvo: false })}
                placeholder="Ex.: prefere esmalte claro, tem um cachorro, interfone com defeito…" />
            </div>
            {ficha.salvo && <div className="aviso aviso-ok" role="status">Anotação salva.</div>}
            <button className={css.botao} onClick={salvarFicha}>Salvar anotação</button>
            <button className={css.botaoContorno} onClick={() => { const v = ficha.vizinhoId; setFicha(null); conversar(v); }}>Mensagem</button>
          </div>
        )}
      </Folha>
    </div>
  );
}
