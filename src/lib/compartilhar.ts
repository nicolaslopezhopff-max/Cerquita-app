"use client";

export const urlAbsoluta = (caminho: string) => `${window.location.origin}${caminho}`;

/** Abre o menu de compartilhar do celular; sem ele, copia o texto. */
export async function compartilhar(dados: { titulo: string; texto: string; url?: string }): Promise<"compartilhado" | "copiado" | "cancelado"> {
  if (navigator.share) {
    try {
      await navigator.share({ title: dados.titulo, text: dados.texto, url: dados.url });
      return "compartilhado";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelado";
    }
  }
  await navigator.clipboard.writeText([dados.texto, dados.url].filter(Boolean).join("\n"));
  return "copiado";
}

/** Link do WhatsApp com a mensagem pronta (no Brasil quase tudo passa por lá) */
export const linkWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
