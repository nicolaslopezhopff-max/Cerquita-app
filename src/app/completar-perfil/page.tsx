"use client";

import { useEffect, useRef, useState } from "react";
import { supabase, mensagemErro } from "@/lib/supabase";
import { enviarFoto } from "@/lib/imagem";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { estilo } from "@/components/Categorias";
import { IconeCamera, IconeCasa, IconeMaleta, IconeMarca, IconeVoltar } from "@/components/Icones";
import { I } from "@/components/UI";
import css from "@/components/Visual.module.css";

type Recinto = { id: string; nome: string };
type Categoria = { id: number; nome: string; slug: string };

export default function CompletarPerfil() {
  return (
    <Guarda exige="sem-perfil">
      <Formulario />
    </Guarda>
  );
}

function Formulario() {
  const { sessao, recarregarPerfil, sair } = useAuth();
  const [tipo, setTipo] = useState<"vizinho" | "profissional" | null>(null);
  const [recintos, setRecintos] = useState<Recinto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const nomeInicial = (sessao?.user.user_metadata?.full_name as string) ?? "";

  useEffect(() => {
    const sb = supabase();
    sb.from("recintos").select("id, nome").eq("ativo", true).order("nome").then(({ data }) => setRecintos(data ?? []));
    sb.from("categorias").select("id, nome, slug").order("ordem").then(({ data }) => setCategorias(data ?? []));
  }, []);

  return (
    <main className="tela">
      <div className={css.tela}>
        {tipo ? (
          <div className={`${css.barra} ${css.barraVoltar} ${css.comSair}`}>
            <button aria-label="Voltar" onClick={() => setTipo(null)}><IconeVoltar tamanho={26} /></button>
            <h1>{tipo === "vizinho" ? "Seus dados" : "Perfil profissional"}</h1>
            <button className={css.barraLink} onClick={sair}>Sair</button>
          </div>
        ) : (
          <>
            <div className={css.barra}><div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div><button className={css.barraLink} onClick={sair}>Sair</button></div>
            <header className={`${css.topo} ${css.soTitulo}`}><h1>Como você vai usar o app?</h1></header>
            <ul className={css.grupo}>
              <li>
                <button className={css.opcao} onClick={() => setTipo("vizinho")}>
                  <IconeCasa tamanho={26} />
                  <span><strong>Sou morador</strong>Quero contratar serviços e fazer encomendas no meu condomínio.</span>
                  {I.seta}
                </button>
              </li>
              <li>
                <button className={css.opcao} onClick={() => setTipo("profissional")}>
                  <IconeMaleta tamanho={26} />
                  <span><strong>Sou profissional</strong>Quero oferecer meus serviços aos moradores.</span>
                  {I.seta}
                </button>
              </li>
            </ul>
          </>
        )}
        {tipo === "vizinho" && <FormVizinho recintos={recintos} nomeInicial={nomeInicial} aoConcluir={recarregarPerfil} />}
        {tipo === "profissional" && <FormProfissional recintos={recintos} categorias={categorias} nomeInicial={nomeInicial} aoConcluir={recarregarPerfil} />}
      </div>
    </main>
  );
}

function FormVizinho({ recintos, nomeInicial, aoConcluir }: { recintos: Recinto[]; nomeInicial: string; aoConcluir: () => Promise<void> }) {
  const [nome, setNome] = useState(nomeInicial);
  const [recinto, setRecinto] = useState("");
  const [codigo, setCodigo] = useState("");
  const [torre, setTorre] = useState("");
  const [apto, setApto] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const recintoId = recinto || (recintos.length === 1 ? recintos[0].id : "");

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!recintoId) { setErro("Escolha seu condomínio."); return; }
    setEnviando(true);
    const { error } = await supabase().rpc("registrar_vizinho", {
      p_nome: nome, p_recinto: recintoId, p_codigo: codigo, p_torre: torre, p_apto: apto,
    });
    if (error) { setErro(mensagemErro(error)); setEnviando(false); return; }
    await aoConcluir();
  }

  return (
    <form className={`${css.grupo} ${css.campos}`} onSubmit={enviar}>
      {recintos.length === 1 && <h2>{recintos[0].nome}</h2>}
      <p>Só os profissionais com quem você marcar algo veem sua torre e seu apartamento.</p>
      <div>
        <label htmlFor="nome">Nome</label>
        <input id="nome" autoComplete="name" required value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      {recintos.length > 1 && (
        <div>
          <label htmlFor="recinto">Condomínio</label>
          <select id="recinto" required value={recinto} onChange={(e) => setRecinto(e.target.value)}>
            <option value="">Escolha…</option>
            {recintos.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="codigo">Código do condomínio</label>
        <input id="codigo" required autoCapitalize="characters" autoComplete="off" value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase())} style={{ letterSpacing: "0.12em", fontWeight: 600 }} />
        <p>Está nos cartazes dos elevadores e da portaria.</p>
      </div>
      <div className={css.duplo}>
        <div>
          <label htmlFor="torre">Torre</label>
          <input id="torre" required value={torre} onChange={(e) => setTorre(e.target.value)} />
        </div>
        <div>
          <label htmlFor="apto">Apartamento</label>
          <input id="apto" required inputMode="numeric" value={apto} onChange={(e) => setApto(e.target.value)} />
        </div>
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <button className={css.cheio} disabled={enviando}>{enviando ? "Salvando…" : "Concluir"}</button>
    </form>
  );
}

function FormProfissional({ recintos, categorias, nomeInicial, aoConcluir }: {
  recintos: Recinto[]; categorias: Categoria[]; nomeInicial: string; aoConcluir: () => Promise<void>;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [categoria, setCategoria] = useState<number | null>(null);
  const [documento, setDocumento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [atende, setAtende] = useState<string[] | null>(null);
  const [foto, setFoto] = useState<File | null>(null);
  const [previa, setPrevia] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const selecionados = atende ?? recintos.map((r) => r.id);

  function escolherFoto(f: File | undefined) {
    if (!f) return;
    setFoto(f);
    setPrevia(URL.createObjectURL(f));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!foto) { setErro("Adicione uma foto sua. Os moradores confiam mais quando veem quem vai até a casa deles."); return; }
    if (!categoria) { setErro("Escolha o que você faz."); return; }
    const digitos = documento.replace(/\D/g, "");
    if (digitos.length !== 11 && digitos.length !== 14) { setErro("Informe um CPF (11 dígitos) ou o CNPJ do seu MEI (14 dígitos)."); return; }
    if (selecionados.length === 0) { setErro("Escolha pelo menos um condomínio onde você atende."); return; }
    setEnviando(true);
    try {
      const url = await enviarFoto(foto, "perfil");
      const { error } = await supabase().rpc("registrar_profissional", {
        p_nome: nome, p_cpf_mei: digitos, p_telefone: telefone, p_categoria: categoria, p_foto_url: url, p_recintos: selecionados,
      });
      if (error) throw error;
      await aoConcluir();
    } catch (err) {
      setErro(mensagemErro(err));
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar}>
      <p className={css.intro}><strong>Você tem 2 meses grátis.</strong> Depois escolhe entre Flex (R$ 10 por cliente novo) ou Pro (R$ 29 por mês).</p>

      <div className={css.titulo}><h2>Como os clientes veem você</h2></div>
      <section className={css.grupo}>
        <div className={css.conta}>
          <button type="button" className={css.foto} style={previa ? { backgroundImage: `url(${previa})` } : undefined}
            onClick={() => entrada.current?.click()} aria-label="Escolher foto">
            {!previa && <IconeCamera />}
          </button>
          <div>
            <p>Os moradores confiam mais quando veem quem vai até a casa deles.</p>
            <button type="button" className={css.acao} onClick={() => entrada.current?.click()}>{previa ? "Trocar foto" : "Adicionar foto"}</button>
          </div>
          <input ref={entrada} type="file" accept="image/*" hidden style={{ display: "none" }} onChange={(e) => escolherFoto(e.target.files?.[0])} />
        </div>
        <div className={`${css.campos} ${css.depois}`}>
          <div>
            <label htmlFor="nome">Nome</label>
            <input id="nome" autoComplete="name" required value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
        </div>
      </section>

      <section>
        <div className={css.titulo}><h2>O que você faz?</h2></div>
        <div className={css.categorias}>
          {categorias.map((c) => (
            <button type="button" key={c.id} aria-pressed={categoria === c.id} onClick={() => setCategoria(c.id)}><span>{estilo(c.slug).icone}</span>{c.nome}</button>
          ))}
        </div>
      </section>

      {recintos.length > 1 && (
        <section>
          <div className={css.titulo}><h2>Onde você atende?</h2></div>
          <div className={`${css.grupo} ${css.escolhas}`}>
            {recintos.map((r) => {
              const ativo = selecionados.includes(r.id);
              return (
                <button type="button" key={r.id} aria-pressed={ativo}
                  onClick={() => setAtende(ativo ? selecionados.filter((x) => x !== r.id) : [...selecionados, r.id])}>
                  {r.nome}{ativo && I.check}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className={css.titulo}><h2>Só para a equipe do Cerquita</h2></div>
      <section className={`${css.grupo} ${css.campos}`}>
        <div>
          <label htmlFor="doc">CPF ou CNPJ do MEI</label>
          <input id="doc" required inputMode="numeric" autoComplete="off" value={documento} onChange={(e) => setDocumento(e.target.value)} />
          <p>Não aparece para ninguém. Serve para dar segurança aos moradores.</p>
        </div>
        <div>
          <label htmlFor="tel">Celular</label>
          <input id="tel" type="tel" autoComplete="tel" inputMode="tel" required value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          <p>Só para a equipe falar com você.</p>
        </div>
        {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
        <button className={css.cheio} disabled={enviando}>{enviando ? "Salvando…" : "Concluir cadastro"}</button>
      </section>
    </form>
  );
}
