"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, I } from "@/components/UI";
import { IconeVoltar } from "@/components/Icones";
import css from "@/components/Visual.module.css";
import { dataSP, precoCurto, somarDias } from "@/lib/formatos";
import { plural } from "@/lib/estatisticas";
import type { Produto } from "@/lib/tipos";

type Info = Produto & { prof: { perfil: { nome: string; foto_url: string | null } } };

export default function Encomendar() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { produtoId } = useParams<{ produtoId: string }>();
  const { perfil } = useAuth();
  const router = useRouter();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [data, setData] = useState("");
  const [escolhas, setEscolhas] = useState<Record<string, string>>({});
  const [detalhes, setDetalhes] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    supabase().from("produtos_encomenda")
      .select("*, prof:profissionais(perfil:profiles!profissionais_id_fkey(nome, foto_url))")
      .eq("id", produtoId).maybeSingle()
      .then(({ data }) => setInfo((data as unknown as Info) ?? null));
  }, [produtoId]);

  const barra = (
    <div className={`${css.barra} ${css.barraVoltar}`}>
      <button aria-label="Voltar" onClick={() => router.back()}><IconeVoltar tamanho={26} /></button>
      <h1>Encomendar</h1>
    </div>
  );

  if (info === undefined) return <Casca semNav><div className={css.tela}>{barra}<Carregando /></div></Casca>;
  if (info === null) return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <section className={`${css.grupo} ${css.vazio}`}><strong>Produto não encontrado</strong></section>
      </div>
    </Casca>
  );

  const minimo = somarDias(dataSP(), info.antecedencia_dias);
  const opcoes = Array.isArray(info.opcoes) ? info.opcoes : [];

  async function enviar() {
    if (!info || !perfil) return;
    setErro("");
    if (!data) { setErro("Escolha a data de entrega."); return; }
    if (data < minimo) { setErro(`Escolha uma data a partir de ${minimo.split("-").reverse().join("/")}.`); return; }
    const faltando = opcoes.find((o) => !escolhas[o.nome]);
    if (faltando) { setErro(`Escolha: ${faltando.nome}.`); return; }
    const texto = [...opcoes.map((o) => `${o.nome}: ${escolhas[o.nome]}`), detalhes.trim()].filter(Boolean).join("\n");
    setEnviando(true);
    const { error } = await supabase().from("encomendas").insert({
      vizinho_id: perfil.id, profissional_id: info.profissional_id, produto_id: info.id,
      data_entrega: data, detalhes: texto || null,
    });
    setEnviando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    router.replace("/reservas?aba=encomendas&nova=1");
  }

  return (
    <Casca semNav>
      <div className={`${css.tela} ${css.comRodape}`}>
        {barra}

        <section className={css.grupo}>
          <div className={css.servico}>
            <Avatar nome={info.prof.perfil.nome} foto={info.prof.perfil.foto_url} tamanho={52} />
            <div>
              <h2>{info.nome}</h2>
              <p>com {info.prof.perfil.nome}</p>
              <p>A partir de <b>{precoCurto(info.preco_base)}</b></p>
            </div>
          </div>
          {info.descricao && <p className={css.naHora}>{info.descricao}</p>}
        </section>

        {opcoes.map((o) => (
          <section key={o.nome} role="group" aria-label={o.nome}>
            <div className={css.titulo}><h2>{o.nome}</h2></div>
            <div className={`${css.grupo} ${css.escolhas}`}>
              {o.valores.map((v) => (
                <button key={v} type="button" aria-pressed={escolhas[o.nome] === v} onClick={() => setEscolhas({ ...escolhas, [o.nome]: v })}>
                  <span>{v}</span>{escolhas[o.nome] === v && I.check}
                </button>
              ))}
            </div>
          </section>
        ))}

        <div className={css.titulo}><h2>Entrega</h2></div>
        <section className={`${css.grupo} ${css.campos}`}>
          <div>
            <label htmlFor="data">Data de entrega</label>
            <input id="data" type="date" min={minimo} value={data} onChange={(e) => setData(e.target.value)} />
            {info.antecedencia_dias > 0 && <p>Precisa de pelo menos {plural(info.antecedencia_dias, "dia", "dias")} de antecedência.</p>}
          </div>
          <div>
            <label htmlFor="det">Detalhes do pedido (opcional)</label>
            <textarea id="det" rows={3} placeholder="Ex.: escrever “Feliz aniversário, Ana”, sem lactose…" value={detalhes} onChange={(e) => setDetalhes(e.target.value)} />
          </div>
        </section>

        <p className={css.nota}>
          Entrega na <strong>torre {perfil?.torre}, apto {perfil?.apto}</strong>. O profissional confirma o pedido e o preço final; o pagamento é combinado direto com ele.
        </p>

        <div className={css.rodape}>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <button className={css.cheio} disabled={enviando} onClick={enviar}>{enviando ? "Enviando…" : "Enviar pedido"}</button>
        </div>
      </div>
    </Casca>
  );
}
