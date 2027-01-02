"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { lembrarVolta } from "@/components/Guarda";
import { TelaCarregando } from "@/components/TelaCarregando";
import { IconeCasa, IconeMarca } from "@/components/Icones";
import { Carregando, I } from "@/components/UI";
import { Dados, type Dado } from "@/components/Dados";
import { estilo } from "@/components/Categorias";
import css from "@/components/Visual.module.css";
import { plural } from "@/lib/estatisticas";
import { duracao, precoCurto } from "@/lib/formatos";

type Cartao = {
  id: string; nome: string; foto_url: string | null; bio: string | null; categoria: string | null; categoria_slug: string | null;
  nota: number; n_avaliacoes: number; experiencia_anos: number | null; formas_pagamento: string[];
  condominios: string[]; servicos: { nome: string; preco: number; duracao_min: number }[]; produtos: { nome: string; preco_base: number }[];
};

/** Cartão público do profissional, para ele divulgar no Instagram e no WhatsApp. */
export default function CartaoPublico() {
  return <Suspense fallback={<TelaCarregando />}><Conteudo /></Suspense>;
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

  const dados: Dado[] = [];
  if (c?.condominios.length) dados.push({ icone: <IconeCasa />, rotulo: "Atende", valor: c.condominios });
  if (c?.experiencia_anos) dados.push({ icone: I.escudo, rotulo: "Experiência", valor: plural(c.experiencia_anos, "ano", "anos") });
  if (c?.formas_pagamento?.length) dados.push({ icone: I.cartao, rotulo: "Pagamento", valor: c.formas_pagamento });

  return (
    <main className="tela">
      <div className={css.tela}>
        <div className={css.barra}><div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div></div>
        {c === undefined ? <Carregando /> : c === null ? (
          <section className={`${css.grupo} ${css.vazio}`}><strong>Cartão não encontrado</strong><p>Este profissional não está disponível no momento.</p></section>
        ) : (
          <>
            <header className={css.apresentacao}>
              <div className={css.foto} style={c.foto_url ? { backgroundImage: `url(${c.foto_url})` } : undefined}>{!c.foto_url && estilo(c.categoria_slug).icone}</div>
              <h1>{c.nome}</h1>
              {c.categoria && <p>{c.categoria}</p>}
              <p>{c.n_avaliacoes
                ? <><b>★ {Number(c.nota).toFixed(1).replace(".", ",")}</b> ({plural(c.n_avaliacoes, "avaliação", "avaliações")})</>
                : "Novo no Cerquita"}</p>
              {sessao && perfil && <button onClick={() => router.push(`/p/${id}`)}>Abrir no app e reservar</button>}
            </header>

            {c.bio && (
              <>
                <div className={css.titulo}><h2>Sobre</h2></div>
                <section className={css.grupo}><p className={css.texto}>{c.bio}</p></section>
              </>
            )}
            {dados.length > 0 && <Dados itens={dados} />}

            {c.servicos.length > 0 && (
              <>
                <div className={css.titulo}><h2>Serviços</h2></div>
                <ul className={css.grupo}>
                  {c.servicos.map((s) => (
                    <li key={s.nome} className={css.oferta}><div><h3>{s.nome}</h3><p>{duracao(s.duracao_min)}</p></div><strong>{precoCurto(s.preco)}</strong></li>
                  ))}
                </ul>
              </>
            )}
            {c.produtos.length > 0 && (
              <>
                <div className={css.titulo}><h2>Encomendas</h2></div>
                <ul className={css.grupo}>
                  {c.produtos.map((p) => (
                    <li key={p.nome} className={css.oferta}><div><h3>{p.nome}</h3><p>Preço a partir de</p></div><strong>{precoCurto(p.preco_base)}</strong></li>
                  ))}
                </ul>
              </>
            )}

            {!(sessao && perfil) && (
              <section className={`${css.grupo} ${css.campos}`}>
                <h2>Reserve pelo Cerquita</h2>
                <p>O Cerquita é o app de serviços do seu condomínio. Para se cadastrar como morador, você precisa do código do condomínio: peça na administração ou procure nos cartazes.</p>
                <div className={css.botoes}>
                  <button className={css.cheio} onClick={() => ir("/cadastro")}>Criar minha conta</button>
                  <button className={css.claro} onClick={() => ir("/entrar")}>Já tenho conta</button>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
