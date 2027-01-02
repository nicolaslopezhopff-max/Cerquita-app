"use client";

import { useEffect } from "react";
import css from "@/components/Visual.module.css";

export type Msg = { tipo: "ok" | "erro"; texto: string } | null;

/** Mensagem curta acima do menu; some sozinha (ou com um toque) para não tapar a tela */
export function Recado({ msg, setMsg }: { msg: Msg; setMsg: (m: Msg) => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.tipo === "ok" ? 5000 : 9000);
    return () => clearTimeout(t);
  }, [msg, setMsg]);
  if (!msg) return null;
  return (
    <div className={`${css.recadoBaixo} ${msg.tipo === "erro" ? css.recadoErro : ""}`} role={msg.tipo === "erro" ? "alert" : "status"} onClick={() => setMsg(null)}>
      {msg.texto}
    </div>
  );
}
