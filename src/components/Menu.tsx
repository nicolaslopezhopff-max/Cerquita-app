"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/Auth";
import { I } from "@/components/UI";
import { observarMenu, temMenu } from "@/lib/menu";
import css from "@/components/Visual.module.css";

/** `dentro`: telas que se abrem a partir desta aba e a mantêm marcada */
type Aba = { href: string; rotulo: string; icone: React.ReactNode; dentro?: string[] };

const ABAS_PROFISSIONAL: Aba[] = [
  { href: "/inicio", rotulo: "Agenda", icone: I.calendario },
  { href: "/servicos", rotulo: "Serviços", icone: I.lista },
  { href: "/horarios", rotulo: "Horários", icone: I.relogio },
  { href: "/mensagens", rotulo: "Mensagens", icone: I.chat },
  { href: "/perfil", rotulo: "Conta", icone: I.pessoa },
];
const ABAS_MORADOR: Aba[] = [
  { href: "/inicio", rotulo: "Buscar", icone: I.busca },
  { href: "/reservas", rotulo: "Reservas", icone: I.calendario, dentro: ["/orcamentos"] },
  { href: "/mensagens", rotulo: "Mensagens", icone: I.chat },
  { href: "/perfil", rotulo: "Perfil", icone: I.pessoa },
];

const naRota = (caminho: string, base: string) => caminho === base || caminho.startsWith(`${base}/`);

/** Menu inferior. Fica no layout, e não em cada tela, para a cápsula deslizar de uma aba à outra. */
export function Menu() {
  const { perfil } = useAuth();
  const visivel = useSyncExternalStore(observarMenu, temMenu, () => false);
  if (!perfil || !visivel) return null;
  return <Barra abas={perfil.tipo === "profissional" ? ABAS_PROFISSIONAL : ABAS_MORADOR} />;
}

function Barra({ abas }: { abas: Aba[] }) {
  const caminho = usePathname();
  const router = useRouter();
  const barra = useRef<HTMLDivElement>(null);
  const lente = useRef<HTMLSpanElement>(null);
  const toque = useRef<{ id: number; x: number } | null>(null);
  const ignorarClique = useRef(false);

  // A cápsula vai para a aba tocada na hora, sem esperar a tela nova
  const [alvo, setAlvo] = useState<number | null>(null);
  const [anterior, setAnterior] = useState(caminho);
  if (anterior !== caminho) { setAnterior(caminho); setAlvo(null); }

  const [arrasto, setArrasto] = useState<number | null>(null);
  const daRota = Math.max(0, abas.findIndex((a) => naRota(caminho, a.href) || a.dentro?.some((d) => naRota(caminho, d))));
  const atual = alvo ?? daRota;
  const marcada = arrasto === null ? atual : Math.round(arrasto);

  // Ao trocar de aba, a cápsula cresce um pouco no caminho, como uma lente
  const ultima = useRef(atual);
  useEffect(() => {
    if (ultima.current === atual) return;
    ultima.current = atual;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    lente.current?.animate([{ transform: "none" }, { transform: "scale(1.16, 1.1)", offset: 0.35 }, { transform: "none" }], { duration: 420, easing: "ease-out" });
  }, [atual]);

  const posicao = (x: number) => {
    const r = barra.current!.getBoundingClientRect();
    return Math.min(abas.length - 1, Math.max(0, ((x - r.left) / r.width) * abas.length - 0.5));
  };
  const soltar = () => { toque.current = null; setArrasto(null); };

  return (
    <nav
      className={css.menu}
      aria-label="Menu principal"
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        ignorarClique.current = false;
        if (e.isPrimary && e.button === 0) toque.current = { id: e.pointerId, x: e.clientX };
      }}
      onPointerMove={(e) => {
        const t = toque.current;
        if (!t || t.id !== e.pointerId || (arrasto === null && Math.abs(e.clientX - t.x) < 8)) return;
        if (arrasto === null) { e.currentTarget.setPointerCapture(e.pointerId); ignorarClique.current = true; }
        setArrasto(posicao(e.clientX));
      }}
      onPointerUp={(e) => {
        if (arrasto !== null) {
          const i = Math.round(posicao(e.clientX));
          if (!naRota(caminho, abas[i].href)) { setAlvo(i); router.push(abas[i].href); }
        }
        soltar();
      }}
      onPointerCancel={soltar}
      onClickCapture={(e) => {
        if (ignorarClique.current) { e.preventDefault(); e.stopPropagation(); ignorarClique.current = false; }
      }}
    >
      <div ref={barra} style={{ "--n": abas.length, "--i": arrasto ?? atual } as React.CSSProperties}>
        <span className={css.lente} data-arrastando={arrasto !== null || undefined} aria-hidden="true"><span ref={lente} /></span>
        {abas.map((a, i) => (
          <Link key={a.href} href={a.href} draggable={false} data-marcada={marcada === i || undefined}
            aria-current={naRota(caminho, a.href) ? "page" : undefined}
            onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !naRota(caminho, a.href)) setAlvo(i); }}>
            {a.icone}
            {a.rotulo}
          </Link>
        ))}
      </div>
    </nav>
  );
}
