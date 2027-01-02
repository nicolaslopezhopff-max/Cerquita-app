import Link from "next/link";
import { IconeMarca } from "@/components/Icones";
import css from "@/components/Visual.module.css";

/** Endereço que não existe */
export default function NaoEncontrada() {
  return (
    <main className="tela">
      <div className={css.tela}>
        <div className={css.barra}><div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div></div>
        <section className={`${css.grupo} ${css.vazio}`}>
          <strong>Página não encontrada</strong>
          <p>O endereço pode estar errado ou a página não existe mais.</p>
          <Link href="/" className={css.cheio}>Ir para o início</Link>
        </section>
      </div>
    </main>
  );
}
