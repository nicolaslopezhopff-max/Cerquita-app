"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { lembrarVolta } from "@/components/Guarda";
import { TelaCarregando } from "@/components/TelaCarregando";
import { IconeCasa, IconeMarca } from "@/components/Icones";
import { Carregando, I } from "@/components/UI";
import { estilo } from "@/components/Categorias";
import css from "@/components/Telas.module.css";
import { plural } from "@/lib/estatisticas";
import { dinheiro, duracao } from "@/lib/formatos";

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

  return (
    <main className="tela">
      <div className={css.tela}>
        <header className={`${css.barraPerfil} ${css.barraTitulo}`}>
          <div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div>
        </header>
        {c === undefined ? <Carregando /> : c === null ? (
          <section className={`${css.bloco} ${css.vazio}`}><strong>Cartão não encontrado</strong><p>Este profissional não está disponível no momento.</p></section>
        ) : (
          <>
            <section className={`${css.bloco} ${css.resumo}`}>
              <div className={css.identidade}>
                <div className={css.foto} style={c.foto_url ? { backgroundImage: `url(${c.foto_url})` } : undefined}>{!c.foto_url && estilo(c.categoria_slug).icone}</div>
                <div>
                  <h1>{c.nome}</h1>
                  {c.categoria && <div className={css.categoria}>{c.categoria}</div>}
                  <div className={css.nota}>
                    {c.n_avaliacoes
                      ? <span>★ {Number(c.nota).toFixed(1).replace(".", ",")} <small>({plural(c.n_avaliacoes, "avaliação", "avaliações")})</small></span>
                      : <small>Novo no Cerquita</small>}
                  </div>
                </div>
              </div>
              {c.bio && <p className={css.bio}>{c.bio}</p>}
              <ul className={css.fatos}>
                {c.condominios.length > 0 && <li><IconeCasa /><span>Atende {c.condominios.join(", ")}</span></li>}
                {!!c.experiencia_anos && <li>{I.escudo}<span>{plural(c.experiencia_anos, "ano", "anos")} de experiência</span></li>}
                {c.formas_pagamento?.length > 0 && <li>{I.cartao}<span>Aceita {c.formas_pagamento.join(", ")}</span></li>}
              </ul>
              {sessao && perfil && <button className={`${css.botao} ${css.largo}`} onClick={() => router.push(`/p/${id}`)}>Abrir no app e reservar</button>}
            </section>

            {c.servicos.length > 0 && (
              <section className={css.bloco}>
                <div className={css.titulo}><h2>Serviços</h2></div>
                <ul className={css.linhas}>
                  {c.servicos.map((s) => (
                    <li key={s.nome}><div><h3>{s.nome}</h3><p>{duracao(s.duracao_min)}</p></div><strong className={css.valor}>{dinheiro(s.preco)}</strong></li>
                  ))}
                </ul>
              </section>
            )}
            {c.produtos.length > 0 && (
              <section className={css.bloco}>
                <div className={css.titulo}><h2>Encomendas</h2></div>
                <ul className={css.linhas}>
                  {c.produtos.map((p) => (
                    <li key={p.nome}><h3>{p.nome}</h3><div className={css.preco}>a partir de<strong>{dinheiro(p.preco_base)}</strong></div></li>
                  ))}
                </ul>
              </section>
            )}

            {!(sessao && perfil) && (
              <section className={`${css.bloco} ${css.formulario}`}>
                <h2>Reserve pelo Cerquita</h2>
                <p>O Cerquita é o app de serviços do seu condomínio. Para se cadastrar como morador, você precisa do código do condomínio: peça na administração ou procure nos cartazes.</p>
                <div className={css.folhaBotoes}>
                  <button className={css.botao} onClick={() => ir("/cadastro")}>Criar minha conta</button>
                  <button className={css.botaoContorno} onClick={() => ir("/entrar")}>Já tenho conta</button>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
