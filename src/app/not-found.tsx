import Link from "next/link";
import { IconeMarca } from "@/components/Icones";
import css from "@/components/Telas.module.css";

/** Endereço que não existe */
export default function NaoEncontrada() {
  return (
    <main className="tela">
      <div className={css.tela}>
        <header className={`${css.barraPerfil} ${css.barraTitulo}`}>
          <div className={css.marca}><IconeMarca tamanho={26} /> Cerquita</div>
        </header>
        <section className={`${css.bloco} ${css.vazio}`}>
          <strong>Página não encontrada</strong>
          <p>O endereço pode estar errado ou a página não existe mais.</p>
          <Link href="/" className={css.botao}>Ir para o início</Link>
        </section>
      </div>
    </main>
  );
}
