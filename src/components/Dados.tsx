import css from "@/components/Visual.module.css";

export type Dado = { icone: React.ReactNode; rotulo: string; valor: string | string[] };

/** Dados do profissional, um por linha: o que é à esquerda, a resposta à direita. */
export function Dados({ itens }: { itens: Dado[] }) {
  return (
    <ul className={`${css.grupo} ${css.dados}`}>
      {itens.map((d) => (
        <li key={d.rotulo}>
          {d.icone}
          <span>{d.rotulo}</span>
          <b>{[d.valor].flat().map((v) => <span key={v}>{v}</span>)}</b>
        </li>
      ))}
    </ul>
  );
}
