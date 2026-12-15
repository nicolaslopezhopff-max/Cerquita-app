"use client";

import { supabase } from "@/lib/supabase";

export type EstadoPush = "nao-configurado" | "indisponivel" | "precisa-instalar" | "bloqueado" | "desligado" | "ligado";

const ehIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
const suporta = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// A chave pública fica no banco (o admin ativa as notificações no painel)
let chavePublica: Promise<string | null> | null = null;
export function obterChavePublica(): Promise<string | null> {
  chavePublica ??= Promise.resolve(supabase().rpc("chave_push_publica")).then(({ data }) => (data as string | null) || null, () => null);
  return chavePublica;
}
export function esquecerChavePublica() { chavePublica = null; }

function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const bruto = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (!suporta()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

async function registrarNoBanco(inscricao: PushSubscription) {
  const j = inscricao.toJSON();
  const { error } = await supabase().rpc("registrar_push", { p_endpoint: j.endpoint, p_chaves: j.keys });
  if (error) throw error;
}

/** Situação das notificações neste aparelho */
export async function estadoPush(): Promise<EstadoPush> {
  if (typeof window === "undefined") return "indisponivel";
  if (!(await obterChavePublica())) return "nao-configurado";
  // No iPhone, o push só funciona com o app adicionado à Tela de Início
  if (ehIOS() && !instalado()) return "precisa-instalar";
  if (!suporta()) return "indisponivel";
  if (Notification.permission === "denied") return "bloqueado";
  return (await inscricaoAtual()) && Notification.permission === "granted" ? "ligado" : "desligado";
}

/** Pede permissão, inscreve este aparelho e liga à conta atual */
export async function ligarPush(): Promise<EstadoPush> {
  const chave = await obterChavePublica();
  if (!chave) return "nao-configurado";
  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") return permissao === "denied" ? "bloqueado" : "desligado";
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  let inscricao = await reg.pushManager.getSubscription();
  // Inscrição feita com outra chave (o admin trocou as chaves): refaz
  const atual = inscricao?.options.applicationServerKey;
  if (inscricao && atual && btoa(String.fromCharCode(...new Uint8Array(atual))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== chave) {
    await inscricao.unsubscribe();
    inscricao = null;
  }
  inscricao ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chave) });
  await registrarNoBanco(inscricao);
  return "ligado";
}

/** Ao abrir o app: garante que este aparelho avisa a conta que está logada agora */
export async function sincronizarPush(): Promise<void> {
  try {
    if (!suporta() || Notification.permission !== "granted") return;
    const inscricao = await inscricaoAtual();
    if (inscricao) await registrarNoBanco(inscricao);
  } catch { /* sem push neste aparelho */ }
}

/** Ao sair da conta: este aparelho deixa de receber os avisos dela */
export async function esquecerAparelho(): Promise<void> {
  try {
    const inscricao = await inscricaoAtual();
    if (inscricao) await supabase().from("push_subscriptions").delete().eq("endpoint", inscricao.endpoint);
  } catch { /* nada a fazer */ }
}

/** Admin: gera o par de chaves no próprio navegador (a chave privada nunca sai daqui a não ser para o banco) */
export async function gerarChavesPush(): Promise<{ publica: string; privada: string }> {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const bruta = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const jwk = await crypto.subtle.exportKey("jwk", par.privateKey);
  return { publica: b64url(bruta), privada: jwk.d! };
}
