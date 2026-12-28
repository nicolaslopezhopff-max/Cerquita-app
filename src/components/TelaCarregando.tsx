import css from "@/components/Telas.module.css";

/** Espera de tela inteira: a barra laranja já aparece, para a tela seguinte não dar um salto */
export function TelaCarregando() {
  return (
    <main className="tela">
      <div className={css.tela}>
        <div className={css.barraPerfil} />
        <div className="carregando" role="status" aria-label="Carregando" />
      </div>
    </main>
  );
}
