"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/Auth";
import { iniciais } from "@/lib/formatos";
import { IconeVoltar } from "@/components/Icones";

const svg = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export const I = {
  busca: <svg {...svg}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>,
  calendario: <svg {...svg}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>,
  chat: <svg {...svg}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>,
  pessoa: <svg {...svg}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>,
  lista: <svg {...svg}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>,
  relogio: <svg {...svg}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  coracao: <svg {...svg}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>,
  coracaoCheio: <svg {...svg} fill="currentColor"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>,
  escudo: <svg {...svg}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /></svg>,
  enviar: <svg {...svg}><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" /></svg>,
  sino: <svg {...svg}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>,
  estrela: <svg {...svg}><path d="m12 3 2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z" /></svg>,
  alerta: <svg {...svg}><path d="M12 4 2.5 20h19zM12 10v4M12 17h.01" /></svg>,
  mais: <svg {...svg}><path d="M12 5v14M5 12h14" /></svg>,
};

export function Avatar({ nome, foto, tamanho = 48 }: { nome?: string | null; foto?: string | null; tamanho?: number }) {
  return (
    <div className="avatar" style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.36, backgroundImage: foto ? `url(${foto})` : undefined }}>
      {!foto && iniciais(nome)}
    </div>
  );
}

export function Estrelas({ nota, total }: { nota: number; total?: number }) {
  if (!total) return <span className="etiqueta terracota">Novo</span>;
  return <span className="estrelas">★ {Number(nota).toFixed(1).replace(".", ",")} <span className="suave">({total})</span></span>;
}

export function Topo({ titulo, voltar, direita }: { titulo: string; voltar?: boolean | string; direita?: React.ReactNode }) {
  const router = useRouter();
  return (
    <div className="topo">
      {voltar && (
        <button className="voltar" aria-label="Voltar" onClick={() => (typeof voltar === "string" ? router.push(voltar) : router.back())}>
          <IconeVoltar />
        </button>
      )}
      <h1>{titulo}</h1>
      {direita}
    </div>
  );
}

type ItemNav = { href: string; rotulo: string; icone: React.ReactNode };

export function NavInferior() {
  const { perfil } = useAuth();
  const caminho = usePathname();
  if (!perfil) return null;
  const itens: ItemNav[] = perfil.tipo === "profissional"
    ? [
        { href: "/inicio", rotulo: "Agenda", icone: I.calendario },
        { href: "/servicos", rotulo: "Serviços", icone: I.lista },
        { href: "/horarios", rotulo: "Horários", icone: I.relogio },
        { href: "/mensagens", rotulo: "Mensagens", icone: I.chat },
        { href: "/perfil", rotulo: "Conta", icone: I.pessoa },
      ]
    : [
        { href: "/inicio", rotulo: "Buscar", icone: I.busca },
        { href: "/reservas", rotulo: "Reservas", icone: I.calendario },
        { href: "/mensagens", rotulo: "Mensagens", icone: I.chat },
        { href: "/perfil", rotulo: "Perfil", icone: I.pessoa },
      ];
  return (
    <nav className="nav-inferior">
      <div>
        {itens.map((i) => (
          <Link key={i.href} href={i.href} className={"nav-item" + (caminho.startsWith(i.href) ? " ativo" : "")}>
            {i.icone}
            {i.rotulo}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Estrutura das telas internas: conteúdo + menu inferior */
export function Casca({ children, semNav }: { children: React.ReactNode; semNav?: boolean }) {
  return (
    <>
      <main className={"tela" + (semNav ? "" : " tela-app")}>{children}</main>
      {!semNav && <NavInferior />}
    </>
  );
}

export function Vazio({ titulo, texto }: { titulo: string; texto?: string }) {
  return (
    <div className="cartao pilha centro" style={{ padding: 28 }}>
      <strong>{titulo}</strong>
      {texto && <p className="suave">{texto}</p>}
    </div>
  );
}

export function Carregando() {
  return <div className="carregando" />;
}

export function Folha({ aberta, aoFechar, children }: { aberta: boolean; aoFechar: () => void; children: React.ReactNode }) {
  if (!aberta) return null;
  return (
    <div className="fundo-folha" onClick={aoFechar}>
      <div className="folha" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

export const STATUS_RESERVA: Record<string, { rotulo: string; cor: string }> = {
  pendente: { rotulo: "Aguardando resposta", cor: "amarela" },
  confirmada: { rotulo: "Confirmada", cor: "verde" },
  recusada: { rotulo: "Recusada", cor: "vermelha" },
  cancelada: { rotulo: "Cancelada", cor: "" },
  concluida: { rotulo: "Concluída", cor: "terracota" },
  ausencia_cliente: { rotulo: "Cliente ausente", cor: "vermelha" },
  ausencia_profissional: { rotulo: "Profissional não veio", cor: "vermelha" },
};

export const STATUS_ENCOMENDA: Record<string, { rotulo: string; cor: string }> = {
  solicitada: { rotulo: "Aguardando resposta", cor: "amarela" },
  aceita: { rotulo: "Aceita", cor: "verde" },
  recusada: { rotulo: "Recusada", cor: "vermelha" },
  entregue: { rotulo: "Entregue", cor: "terracota" },
  cancelada: { rotulo: "Cancelada", cor: "" },
};

export function Etiqueta({ mapa, status, cancelTarde }: { mapa: Record<string, { rotulo: string; cor: string }>; status: string; cancelTarde?: boolean }) {
  const s = mapa[status] ?? { rotulo: status, cor: "" };
  return <span className={"etiqueta " + s.cor}>{cancelTarde ? "Cancelada em cima da hora" : s.rotulo}</span>;
}
