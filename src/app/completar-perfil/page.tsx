"use client";

import { useEffect, useRef, useState } from "react";
import { supabase, mensagemErro } from "@/lib/supabase";
import { enviarFoto } from "@/lib/imagem";
import { useAuth } from "@/components/Auth";
import { Guarda } from "@/components/Guarda";
import { IconeCamera, IconeCasa, IconeMaleta, IconeVoltar, Marca } from "@/components/Icones";

type Recinto = { id: string; nome: string };
type Categoria = { id: number; nome: string; tipo: string };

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
    sb.from("categorias").select("id, nome, tipo").order("ordem").then(({ data }) => setCategorias(data ?? []));
  }, []);

  return (
    <main className="tela">
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <div style={{ flex: "none" }}><Marca /></div>
        <button className="botao botao-texto" style={{ flex: "none" }} onClick={sair}>Sair</button>
      </div>

      {!tipo && (
        <div className="pilha">
          <h1>Bem-vindo!</h1>
          <p className="suave">Como você vai usar o Cerquita?</p>
          <button className="escolha" onClick={() => setTipo("vizinho")}>
            <span className="escolha-icone"><IconeCasa /></span>
            <span><strong>Sou morador</strong><span className="suave">Quero contratar serviços e fazer encomendas no meu condomínio.</span></span>
          </button>
          <button className="escolha" onClick={() => setTipo("profissional")}>
            <span className="escolha-icone"><IconeMaleta /></span>
            <span><strong>Sou profissional</strong><span className="suave">Quero oferecer meus serviços aos moradores.</span></span>
          </button>
        </div>
      )}

      {tipo && (
        <button className="botao botao-texto" style={{ alignSelf: "flex-start", paddingLeft: 0 }} onClick={() => setTipo(null)}>
          <IconeVoltar tamanho={18} /> Voltar
        </button>
      )}
      {tipo === "vizinho" && <FormVizinho recintos={recintos} nomeInicial={nomeInicial} aoConcluir={recarregarPerfil} />}
      {tipo === "profissional" && <FormProfissional recintos={recintos} categorias={categorias} nomeInicial={nomeInicial} aoConcluir={recarregarPerfil} />}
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
    <form className="pilha" onSubmit={enviar}>
      <h1>Seus dados</h1>
      <p className="suave">Só os profissionais com quem você marcar algo veem sua torre e seu apartamento.</p>
      {erro && <div className="aviso aviso-erro">{erro}</div>}
      <div className="campo">
        <label htmlFor="nome">Nome</label>
        <input id="nome" autoComplete="name" required value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      {recintos.length > 1 && (
        <div className="campo">
          <label htmlFor="recinto">Condomínio</label>
          <select id="recinto" required value={recinto} onChange={(e) => setRecinto(e.target.value)}>
            <option value="">Escolha…</option>
            {recintos.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </div>
      )}
      {recintos.length === 1 && (
        <div className="aviso aviso-info">Condomínio: <strong>{recintos[0].nome}</strong></div>
      )}
      <div className="campo">
        <label htmlFor="codigo">Código do condomínio</label>
        <input id="codigo" required autoCapitalize="characters" autoComplete="off" value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase())} style={{ letterSpacing: "0.15em", fontWeight: 700 }} />
        <span className="ajuda">Está nos cartazes dos elevadores e da portaria.</span>
      </div>
      <div className="linha">
        <div className="campo">
          <label htmlFor="torre">Torre</label>
          <input id="torre" required value={torre} onChange={(e) => setTorre(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="apto">Apartamento</label>
          <input id="apto" required inputMode="numeric" value={apto} onChange={(e) => setApto(e.target.value)} />
        </div>
      </div>
      <button className="botao" disabled={enviando}>{enviando ? "Salvando…" : "Concluir"}</button>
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
    <form className="pilha" onSubmit={enviar}>
      <h1>Seu perfil profissional</h1>
      <p className="suave">Você tem 2 meses grátis. Depois escolhe entre Flex (R$ 10 por cliente novo) ou Pro (R$ 29 por mês).</p>
      {erro && <div className="aviso aviso-erro">{erro}</div>}

      <button type="button" className={"foto-perfil" + (previa ? " com-foto" : "")}
        style={previa ? { backgroundImage: `url(${previa})` } : undefined}
        onClick={() => entrada.current?.click()} aria-label="Escolher foto">
        {!previa && <IconeCamera tamanho={28} />}
      </button>
      <p className="suave centro">{previa ? "Toque para trocar" : "Sua foto (obrigatória)"}</p>
      <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => escolherFoto(e.target.files?.[0])} />

      <div className="campo">
        <label htmlFor="nome">Nome que os clientes vão ver</label>
        <input id="nome" autoComplete="name" required value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>

      <div className="campo">
        <label>O que você faz?</label>
        <div className="chips">
          {categorias.map((c) => (
            <button type="button" key={c.id} className={"chip" + (categoria === c.id ? " ativo" : "")} onClick={() => setCategoria(c.id)}>
              {c.nome}
            </button>
          ))}
        </div>
      </div>

      <div className="campo">
        <label htmlFor="doc">CPF ou CNPJ do MEI</label>
        <input id="doc" required inputMode="numeric" autoComplete="off" value={documento} onChange={(e) => setDocumento(e.target.value)} />
        <span className="ajuda">Não aparece para ninguém. Serve para dar segurança aos moradores.</span>
      </div>

      <div className="campo">
        <label htmlFor="tel">Celular</label>
        <input id="tel" type="tel" autoComplete="tel" inputMode="tel" required value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        <span className="ajuda">Só para contato da equipe do Cerquita.</span>
      </div>

      {recintos.length > 1 && (
        <div className="campo">
          <label>Onde você atende?</label>
          <div className="chips">
            {recintos.map((r) => {
              const ativo = selecionados.includes(r.id);
              return (
                <button type="button" key={r.id} className={"chip" + (ativo ? " ativo" : "")}
                  onClick={() => setAtende(ativo ? selecionados.filter((x) => x !== r.id) : [...selecionados, r.id])}>
                  {r.nome}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button className="botao" disabled={enviando}>{enviando ? "Salvando…" : "Concluir cadastro"}</button>
    </form>
  );
}
