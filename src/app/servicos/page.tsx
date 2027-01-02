"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, mensagemErro } from "@/lib/supabase";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { Carregando, Casca, Folha } from "@/components/UI";
import { IconeMarca } from "@/components/Icones";
import css from "@/components/Visual.module.css";
import { plural } from "@/lib/estatisticas";
import { duracao, precoCurto } from "@/lib/formatos";
import type { Opcao, Produto, Servico } from "@/lib/tipos";

const DURACOES = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240];
const RETORNOS = [7, 10, 14, 15, 21, 28, 30, 45, 60, 90];

type FormServico = { id?: string; nome: string; descricao: string; preco: string; duracao_min: number; ativo: boolean; retorno_dias: number | null };
type FormProduto = { id?: string; nome: string; descricao: string; preco_base: string; antecedencia_dias: string; opcoes: string; ativo: boolean };

const opcoesParaTexto = (o: Opcao[]) => (o ?? []).map((x) => `${x.nome}: ${x.valores.join(", ")}`).join("\n");
const textoParaOpcoes = (t: string): Opcao[] =>
  t.split("\n").map((l) => l.trim()).filter((l) => l.includes(":")).map((l) => {
    const [nome, resto] = [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1)];
    return { nome, valores: resto.split(",").map((v) => v.trim()).filter(Boolean) };
  }).filter((o) => o.nome && o.valores.length);

const numero = (s: string) => Number(String(s).replace(",", "."));

export default function Servicos() {
  return <Guarda exige="com-perfil"><Conteudo /></Guarda>;
}

function Conteudo() {
  const { perfil } = useAuth();
  const [servicos, setServicos] = useState<Servico[] | null>(null);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [fs, setFs] = useState<FormServico | null>(null);
  const [fp, setFp] = useState<FormProduto | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    if (!perfil) return;
    const sb = supabase();
    const [s, p] = await Promise.all([
      sb.from("servicos").select("*").eq("profissional_id", perfil.id).order("created_at"),
      sb.from("produtos_encomenda").select("*").eq("profissional_id", perfil.id).order("created_at"),
    ]);
    setServicos((s.data as Servico[]) ?? []);
    setProdutos((p.data as Produto[]) ?? []);
  }, [perfil]);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvarServico() {
    if (!fs || !perfil) return;
    setErro("");
    if (!fs.nome.trim() || !(numero(fs.preco) >= 0) || fs.preco === "") { setErro("Preencha nome e preço."); return; }
    const linha = { profissional_id: perfil.id, nome: fs.nome.trim(), descricao: fs.descricao.trim() || null, preco: numero(fs.preco), duracao_min: fs.duracao_min, ativo: fs.ativo, retorno_dias: fs.retorno_dias };
    const sb = supabase();
    const { error } = fs.id ? await sb.from("servicos").update(linha).eq("id", fs.id) : await sb.from("servicos").insert(linha);
    if (error) { setErro(mensagemErro(error)); return; }
    setFs(null); carregar();
  }

  async function salvarProduto() {
    if (!fp || !perfil) return;
    setErro("");
    if (!fp.nome.trim() || fp.preco_base === "") { setErro("Preencha nome e preço."); return; }
    const linha = {
      profissional_id: perfil.id, nome: fp.nome.trim(), descricao: fp.descricao.trim() || null, preco_base: numero(fp.preco_base),
      antecedencia_dias: Math.max(0, Math.round(numero(fp.antecedencia_dias) || 0)), opcoes: textoParaOpcoes(fp.opcoes), ativo: fp.ativo,
    };
    const sb = supabase();
    const { error } = fp.id ? await sb.from("produtos_encomenda").update(linha).eq("id", fp.id) : await sb.from("produtos_encomenda").insert(linha);
    if (error) { setErro(mensagemErro(error)); return; }
    setFp(null); carregar();
  }

  return (
    <Casca>
      <div className={css.tela}>
        <div className={css.barra}><div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div></div>
        <header className={`${css.topo} ${css.soTitulo}`}><h1>Serviços</h1></header>
        {servicos === null ? <Carregando /> : (
          <>
            <section>
              <div className={css.titulo}>
                <h2>Com horário</h2>
                <button onClick={() => { setErro(""); setFs({ nome: "", descricao: "", preco: "", duracao_min: 60, ativo: true, retorno_dias: null }); }}>Adicionar</button>
              </div>
              {servicos.length === 0 ? <div className={`${css.grupo} ${css.vazio}`}><strong>Nenhum serviço ainda</strong><p>Ex.: manicure, corte masculino, massagem relaxante.</p></div> : (
                <ul className={css.grupo}>
                  {servicos.map((s) => (
                    <li key={s.id}>
                      <button className={`${css.oferta} ${s.ativo ? "" : css.pausado}`} onClick={() => { setErro(""); setFs({ id: s.id, nome: s.nome, descricao: s.descricao ?? "", preco: String(s.preco), duracao_min: s.duracao_min, ativo: s.ativo, retorno_dias: s.retorno_dias }); }}>
                        <div>
                          <h3>{s.nome}</h3>
                          <p>{!s.ativo && "Pausado, "}{duracao(s.duracao_min)}</p>
                          {!!s.retorno_dias && <p>Lembra o cliente a cada {s.retorno_dias} dias</p>}
                        </div>
                        <strong>{precoCurto(s.preco)}</strong>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <div className={css.titulo}>
                <h2>Encomendas</h2>
                <button onClick={() => { setErro(""); setFp({ nome: "", descricao: "", preco_base: "", antecedencia_dias: "2", opcoes: "", ativo: true }); }}>Adicionar</button>
              </div>
              {produtos.length === 0 ? <div className={`${css.grupo} ${css.vazio}`}><strong>Nenhuma encomenda ainda</strong><p>Para quem vende bolos, doces, marmitas… O cliente escolhe a data de entrega.</p></div> : (
                <ul className={css.grupo}>
                  {produtos.map((p) => (
                    <li key={p.id}>
                      <button className={`${css.oferta} ${p.ativo ? "" : css.pausado}`} onClick={() => { setErro(""); setFp({ id: p.id, nome: p.nome, descricao: p.descricao ?? "", preco_base: String(p.preco_base), antecedencia_dias: String(p.antecedencia_dias), opcoes: opcoesParaTexto(p.opcoes), ativo: p.ativo }); }}>
                        <div>
                          <h3>{p.nome}</h3>
                          <p>{!p.ativo && "Pausado, "}{plural(p.antecedencia_dias, "dia", "dias")} de antecedência</p>
                        </div>
                        <strong>{precoCurto(p.preco_base)}</strong>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <Folha aberta={!!fs} aoFechar={() => setFs(null)}>
          {fs && (
            <>
              <h2>{fs.id ? "Editar serviço" : "Novo serviço"}</h2>
              <div><label htmlFor="s-nome">Nome</label><input id="s-nome" value={fs.nome} onChange={(e) => setFs({ ...fs, nome: e.target.value })} placeholder="Ex.: Manicure" /></div>
              <div><label htmlFor="s-descricao">Descrição (opcional)</label><textarea id="s-descricao" rows={2} value={fs.descricao} onChange={(e) => setFs({ ...fs, descricao: e.target.value })} /></div>
              <div className={css.duplo}>
                <div><label htmlFor="s-preco">Preço (R$)</label><input id="s-preco" inputMode="decimal" value={fs.preco} onChange={(e) => setFs({ ...fs, preco: e.target.value })} /></div>
                <div><label htmlFor="s-duracao">Duração</label>
                  <select id="s-duracao" value={fs.duracao_min} onChange={(e) => setFs({ ...fs, duracao_min: Number(e.target.value) })}>
                    {DURACOES.map((d) => <option key={d} value={d}>{duracao(d)}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="retorno">Lembrar o cliente de voltar</label>
                <select id="retorno" value={fs.retorno_dias ?? ""} onChange={(e) => setFs({ ...fs, retorno_dias: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Não lembrar</option>
                  {RETORNOS.map((d) => <option key={d} value={d}>{d} dias depois</option>)}
                </select>
                <p className={css.ajuda}>Ex.: unhas a cada 15 dias, corte a cada 30. O cliente recebe um aviso “hora de repetir?” com o botão de reservar.</p>
              </div>
              <div className={css.grupo}><label className={css.chave}>Disponível para reservar<input type="checkbox" checked={fs.ativo} onChange={(e) => setFs({ ...fs, ativo: e.target.checked })} /></label></div>
              {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
              <div className={css.botoes}>
                <button className={css.cheio} onClick={salvarServico}>Salvar</button>
                <button className={css.claro} onClick={() => setFs(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>

        <Folha aberta={!!fp} aoFechar={() => setFp(null)}>
          {fp && (
            <>
              <h2>{fp.id ? "Editar encomenda" : "Nova encomenda"}</h2>
              <div><label htmlFor="p-nome">Nome</label><input id="p-nome" value={fp.nome} onChange={(e) => setFp({ ...fp, nome: e.target.value })} placeholder="Ex.: Bolo de aniversário" /></div>
              <div><label htmlFor="p-descricao">Descrição (opcional)</label><textarea id="p-descricao" rows={2} value={fp.descricao} onChange={(e) => setFp({ ...fp, descricao: e.target.value })} /></div>
              <div className={css.duplo}>
                <div><label htmlFor="p-preco">A partir de (R$)</label><input id="p-preco" inputMode="decimal" value={fp.preco_base} onChange={(e) => setFp({ ...fp, preco_base: e.target.value })} /></div>
                <div><label htmlFor="p-dias">Dias antes</label><input id="p-dias" inputMode="numeric" value={fp.antecedencia_dias} onChange={(e) => setFp({ ...fp, antecedencia_dias: e.target.value })} /></div>
              </div>
              <div>
                <label htmlFor="p-opcoes">Opções para o cliente escolher</label>
                <textarea id="p-opcoes" rows={3} value={fp.opcoes} onChange={(e) => setFp({ ...fp, opcoes: e.target.value })} placeholder={"Sabor: Chocolate, Morango, Limão\nTamanho: 15 fatias, 30 fatias"} />
                <p className={css.ajuda}>Uma por linha, no formato “Nome: opção, opção”.</p>
              </div>
              <div className={css.grupo}><label className={css.chave}>Disponível para encomendar<input type="checkbox" checked={fp.ativo} onChange={(e) => setFp({ ...fp, ativo: e.target.checked })} /></label></div>
              {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
              <div className={css.botoes}>
                <button className={css.cheio} onClick={salvarProduto}>Salvar</button>
                <button className={css.claro} onClick={() => setFp(null)}>Voltar</button>
              </div>
            </>
          )}
        </Folha>
      </div>
    </Casca>
  );
}
