"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca } from "@/components/UI";
import { IconeVoltar } from "@/components/Icones";
import css from "@/components/Telas.module.css";
import { dataSP, dinheiro, somarDias } from "@/lib/formatos";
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
    <div className={css.barraPerfil}>
      <button aria-label="Voltar" onClick={() => router.back()}><IconeVoltar tamanho={26} /></button>
      <h1>Encomendar</h1>
    </div>
  );

  if (info === undefined) return <Casca semNav><div className={css.tela}>{barra}<Carregando /></div></Casca>;
  if (info === null) return (
    <Casca>
      <div className={css.tela}>
        {barra}
        <section className={`${css.bloco} ${css.vazio}`}><strong>Produto não encontrado</strong></section>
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

        <section className={`${css.bloco} ${css.resumo}`}>
          <div className={css.pedido}>
            <Avatar nome={info.prof.perfil.nome} foto={info.prof.perfil.foto_url} tamanho={56} />
            <div>
              <h2>{info.nome}</h2>
              <p>de {info.prof.perfil.nome}</p>
            </div>
            <div className={css.preco}>a partir de<strong>{dinheiro(info.preco_base)}</strong></div>
          </div>
          {info.descricao && <p className={css.bio}>{info.descricao}</p>}
        </section>

        <section className={`${css.bloco} ${css.formulario}`}>
          <h2>Seu pedido</h2>
          {opcoes.map((o) => (
            <div key={o.nome} role="group" aria-label={o.nome}>
              <span className={css.rotulo}>{o.nome}</span>
              <div className={css.opcoes}>
                {o.valores.map((v) => (
                  <button key={v} type="button" aria-pressed={escolhas[o.nome] === v} onClick={() => setEscolhas({ ...escolhas, [o.nome]: v })}>{v}</button>
                ))}
              </div>
            </div>
          ))}
          <div>
            <label htmlFor="data">Data de entrega</label>
            <input id="data" type="date" min={minimo} value={data} onChange={(e) => setData(e.target.value)} />
            {info.antecedencia_dias > 0 && <p className={css.ajuda}>Precisa de pelo menos {plural(info.antecedencia_dias, "dia", "dias")} de antecedência.</p>}
          </div>
          <div>
            <label htmlFor="det">Detalhes do pedido</label>
            <textarea id="det" rows={4} placeholder="Ex.: escrever “Feliz aniversário, Ana”, sem lactose…" value={detalhes} onChange={(e) => setDetalhes(e.target.value)} />
          </div>
        </section>

        <p className={css.informe}>
          Entrega na <strong>torre {perfil?.torre}, apto {perfil?.apto}</strong>. O profissional confirma o pedido e o preço final; o pagamento é combinado direto com ele.
        </p>

        <div className={css.rodape}>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <button className={css.botao} disabled={enviando} onClick={enviar}>{enviando ? "Enviando…" : "Enviar pedido"}</button>
        </div>
      </div>
    </Casca>
  );
}
