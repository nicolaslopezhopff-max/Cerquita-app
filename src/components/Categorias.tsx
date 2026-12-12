// Cor suave e ícone próprio para cada categoria (o terracota fica para as ações principais).

type Estilo = { fundo: string; cor: string; icone: React.ReactNode };

const s = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const ESTILO_CATEGORIA: Record<string, Estilo> = {
  unhas: { fundo: "#fde3ea", cor: "#b83a64", icone: <svg {...s}><path d="M9 3h6v4H9zM8 7h8l1 3v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9z" /><path d="M10 13h4" /></svg> },
  cabelo: { fundo: "#ebe4f8", cor: "#6a4bb0", icone: <svg {...s}><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" /></svg> },
  massagem: { fundo: "#dcefe8", cor: "#2f7d68", icone: <svg {...s}><path d="M12 21c-4-2-7-5.5-7-10a7 7 0 0 1 7-7 7 7 0 0 1 7 7c0 4.5-3 8-7 10z" /><path d="M12 8v13M9 12l3 2 3-2" /></svg> },
  depilacao: { fundo: "#fff0d9", cor: "#a8661a", icone: <svg {...s}><path d="M20 4c-6 0-11 4-13 11l-2 5 5-2c7-2 10-8 10-14z" /><path d="M7 17 14 10" /></svg> },
  maquiagem: { fundo: "#fbe2f1", cor: "#a53d84", icone: <svg {...s}><path d="M9 21h6v-7H9zM10 14V9l4-5v10" /></svg> },
  casa: { fundo: "#e0ebf5", cor: "#2f6693", icone: <svg {...s}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" /></svg> },
  doces: { fundo: "#fff2c8", cor: "#94680a", icone: <svg {...s}><path d="M4 21h16v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2zM4 16c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 11V7M12 4.5v.01" /></svg> },
  comida: { fundo: "#fde6da", cor: "#b5502b", icone: <svg {...s}><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1-3 4-3 7h3" /></svg> },
  pets: { fundo: "#e8efd8", cor: "#5b7a23", icone: <svg {...s}><circle cx="7" cy="9" r="1.8" /><circle cx="17" cy="9" r="1.8" /><circle cx="10" cy="5.5" r="1.8" /><circle cx="14" cy="5.5" r="1.8" /><path d="M12 12c-3 0-5.5 3-5.5 5.5 0 1.7 1.5 2.5 3 2l2.5-1 2.5 1c1.5.5 3-.3 3-2C17.5 15 15 12 12 12z" /></svg> },
  aulas: { fundo: "#e2e8fb", cor: "#3d5bb0", icone: <svg {...s}><path d="M3 6c3-1.5 6-1.5 9 0v14c-3-1.5-6-1.5-9 0zM21 6c-3-1.5-6-1.5-9 0v14c3-1.5 6-1.5 9 0z" /></svg> },
  outros: { fundo: "#ece7e2", cor: "#6b5d52", icone: <svg {...s}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /></svg> },
};

const PADRAO = ESTILO_CATEGORIA.outros;
export const estilo = (slug?: string | null) => ESTILO_CATEGORIA[slug ?? ""] ?? PADRAO;

/** Etiqueta colorida com o nome da categoria */
export function EtiquetaCategoria({ slug, nome }: { slug?: string | null; nome?: string | null }) {
  if (!nome) return null;
  const e = estilo(slug);
  return <span className="etiqueta" style={{ background: e.fundo, color: e.cor }}>{nome}</span>;
}

/** Bloco de categoria (ícone num círculo colorido + nome), usado na busca */
export function BlocoCategoria({ slug, nome, ativo, onClick }: { slug: string; nome: string; ativo: boolean; onClick: () => void }) {
  const e = estilo(slug);
  return (
    <button className={"bloco-categoria" + (ativo ? " ativo" : "")} onClick={onClick} style={ativo ? { borderColor: e.cor, background: e.fundo } : undefined}>
      <span className="bloco-categoria-icone" style={{ background: e.fundo, color: e.cor }}>{e.icone}</span>
      <span>{nome}</span>
    </button>
  );
}
