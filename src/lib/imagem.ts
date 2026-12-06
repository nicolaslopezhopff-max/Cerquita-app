"use client";

import { supabase } from "@/lib/supabase";

/** Reduz a foto para no máximo `max` px e converte para JPEG (fotos de celular são enormes). */
export async function reduzirImagem(arquivo: File, max = 900, qualidade = 0.85): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(arquivo);
    const escala = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * escala), h = Math.round(bitmap.height * escala);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
    return await new Promise((ok, falha) =>
      canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Falha ao converter"))), "image/jpeg", qualidade));
  } catch {
    return arquivo; // se o navegador não souber ler o formato, envia o original
  }
}

/** Envia uma foto para a pasta do usuário e devolve o endereço público. */
export async function enviarFoto(arquivo: File, nome: string): Promise<string> {
  const sb = supabase();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error("Sessão expirada. Entre de novo.");
  const blob = await reduzirImagem(arquivo);
  const caminho = `${u.user.id}/${nome}-${Date.now()}.jpg`;
  const { error } = await sb.storage.from("fotos").upload(caminho, blob, { contentType: "image/jpeg", upsert: true });
  if (error) throw error;
  return sb.storage.from("fotos").getPublicUrl(caminho).data.publicUrl;
}
