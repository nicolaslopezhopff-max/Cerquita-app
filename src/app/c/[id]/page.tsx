"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { lembrarVolta } from "@/components/Guarda";
import { Marca } from "@/components/Icones";
import { Avatar, Carregando, Estrelas, Vazio } from "@/components/UI";
import { Selos } from "@/components/Selos";
import { EtiquetaCategoria } from "@/components/Categorias";
import { dinheiro, duracao } from "@/lib/formatos";

type Cartao = {
  id: string; nome: string; foto_url: string | null; bio: string | null; categoria: string | null; categoria_slug: string | null;
  nota: number; n_avaliacoes: number; experiencia_anos: number | null; formas_pagamento: string[];
  condominios: string[]; servicos: { nome: string; preco: number; duracao_min: number }[]; produtos: { nome: string; preco_base: number }[];
};

/** Cartão público do profissional, para ele divulgar no Instagram e no WhatsApp. */
export default function CartaoPublico() {
  return <Suspense fallback={<main className="tela"><Carregando /></main>}><Conteudo /></Suspense>;
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const { sessao, perfil } = useAuth();
  const router = useRouter();
  const [c, setC] = useState<Cartao | null | undefined>(undefined);

  useEffect(() => {
    supabase().rpc("cartao_profissional", { p_id: id }).then(({ data }) => setC((data as Cartao) ?? null));
  }, [id]);

  const ir = (destino: string) => { lembrarVolta(`/p/${id}`); router.push(destino); };

  return (
    <main className="tela" style={{ gap: 16 }}>
      <Marca />
      {c === undefined ? <Carregando /> : c === null ? <Vazio titulo="Cartão não encontrado" texto="Este profissional não está disponível no momento." /> : (
        <>
          <div className="cartao pilha pilha-centro">
            <Avatar nome={c.nome} foto={c.foto_url} tamanho={110} />
            <h1>{c.nome}</h1>
            <div className="linha" style={{ justifyContent: "center", gap: 8 }}>
              {c.categoria && <span style={{ flex: "none" }}><EtiquetaCategoria slug={c.categoria_slug ?? undefined} nome={c.categoria} /></span>}
              <span style={{ flex: "none" }}><Estrelas nota={c.nota} total={c.n_avaliacoes} /></span>
            </div>
            <Selos experiencia={c.experiencia_anos} />
            {c.bio && <p style={{ whiteSpace: "pre-wrap" }}>{c.bio}</p>}
            {c.formas_pagamento?.length > 0 && <span className="suave">Aceita: {c.formas_pagamento.join(", ")}</span>}
            {c.condominios.length > 0 && <span className="suave">Atende: {c.condominios.join(", ")}</span>}
          </div>

          {c.servicos.length > 0 && (
            <div className="secao">
              <span className="secao-titulo">Serviços</span>
              <div className="lista">
                {c.servicos.map((s) => (
                  <div key={s.nome} className="item" style={{ cursor: "default" }}>
                    <div className="item-corpo"><span className="item-titulo">{s.nome}</span><span className="suave">{duracao(s.duracao_min)}</span></div>
                    <span className="preco">{dinheiro(s.preco)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {c.produtos.length > 0 && (
            <div className="secao">
              <span className="secao-titulo">Encomendas</span>
              <div className="lista">
                {c.produtos.map((p) => (
                  <div key={p.nome} className="item" style={{ cursor: "default" }}>
                    <div className="item-corpo"><span className="item-titulo">{p.nome}</span></div>
                    <span className="preco">a partir de {dinheiro(p.preco_base)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sessao && perfil ? (
            <button className="botao" onClick={() => router.push(`/p/${id}`)}>Abrir no app e reservar</button>
          ) : (
            <div className="cartao pilha">
              <strong>Reserve pelo Cerquita</strong>
              <span className="suave">O Cerquita é o app de serviços do seu condomínio. Para se cadastrar como morador você precisa do código do condomínio (fica com a administração ou nos cartazes).</span>
              <button className="botao" onClick={() => ir("/cadastro")}>Criar minha conta</button>
              <button className="botao botao-secundario" onClick={() => ir("/entrar")}>Já tenho conta</button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
