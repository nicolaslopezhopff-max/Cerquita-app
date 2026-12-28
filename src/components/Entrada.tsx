import { IconeMarca } from "@/components/Icones";
import css from "@/components/Telas.module.css";

/** Moldura das telas de entrada (entrar, criar conta, nova senha): marca no topo e blocos embaixo */
export function Entrada({ children }: { children: React.ReactNode }) {
  return (
    <main className="tela">
      <div className={css.tela}>
        <header className={`${css.cabecalho} ${css.entrada}`}>
          <div className={css.marca}><IconeMarca tamanho={30} /> Cerquita</div>
          <p>Profissionais de confiança que vão até a sua casa.</p>
        </header>
        {children}
      </div>
    </main>
  );
}
