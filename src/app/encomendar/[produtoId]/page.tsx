"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Avatar, Carregando, Casca, Topo, Vazio } from "@/components/UI";
import { dataSP, dinheiro, somarDias } from "@/lib/formatos";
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

  if (info === undefined) return <Casca><Carregando /></Casca>;
  if (info === null) return <Casca><Topo titulo="Encomendar" voltar /><Vazio titulo="Produto não encontrado" /></Casca>;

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
      <Topo titulo="Encomendar" voltar />
      <div className="item" style={{ cursor: "default" }}>
        <Avatar nome={info.prof.perfil.nome} foto={info.prof.perfil.foto_url} />
        <div className="item-corpo">
          <span className="item-titulo">{info.nome}</span>
          <span className="suave">de {info.prof.perfil.nome}</span>
        </div>
        <span className="preco">a partir de {dinheiro(info.preco_base)}</span>
      </div>
      {info.descricao && <p>{info.descricao}</p>}

      {opcoes.map((o) => (
        <div key={o.nome} className="campo">
          <label>{o.nome}</label>
          <div className="chips">
            {o.valores.map((v) => (
              <button key={v} type="button" className={"chip" + (escolhas[o.nome] === v ? " ativo" : "")}
                onClick={() => setEscolhas({ ...escolhas, [o.nome]: v })}>{v}</button>
            ))}
          </div>
        </div>
      ))}

      <div className="campo">
        <label htmlFor="data">Data de entrega</label>
        <input id="data" type="date" min={minimo} value={data} onChange={(e) => setData(e.target.value)} />
        <span className="ajuda">Precisa de pelo menos {info.antecedencia_dias} dia(s) de antecedência.</span>
      </div>
      <div className="campo">
        <label htmlFor="det">Detalhes do pedido</label>
        <textarea id="det" rows={4} placeholder="Ex.: escrever “Feliz aniversário, Ana”, sem lactose…" value={detalhes} onChange={(e) => setDetalhes(e.target.value)} />
      </div>
      <div className="aviso aviso-info">
        Entrega na <strong>torre {perfil?.torre}, apto {perfil?.apto}</strong>. O profissional confirma o pedido e o preço final; o pagamento é combinado direto com ele.
      </div>
      {erro && <div className="aviso aviso-erro">{erro}</div>}
      <button className="botao" disabled={enviando} onClick={enviar}>{enviando ? "Enviando…" : "Enviar pedido"}</button>
    </Casca>
  );
}
