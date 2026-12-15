import { sendNotification, setVapidDetails } from "web-push";

// O banco avisa (via pg_net) que há um envio; aqui buscamos o conteúdo uma única vez e entregamos aos celulares.
// As chaves ficam só no banco: nada de segredo em variável de ambiente.
type Inscricao = { endpoint: string; keys: { p256dh: string; auth: string } };
type Trabalho = { subs: Inscricao[]; titulo: string; corpo: string | null; link: string | null; publica: string; privada: string };

const URL_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const CHAVE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const rpc = (funcao: string, corpo: unknown) =>
  fetch(`${URL_SUPABASE}/rest/v1/rpc/${funcao}`, {
    method: "POST",
    headers: { apikey: CHAVE, "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
    cache: "no-store",
  });

export async function POST(req: Request) {
  const { trabalho } = (await req.json().catch(() => ({}))) as { trabalho?: string };
  if (!trabalho || !UUID.test(trabalho)) return new Response("Pedido inválido", { status: 400 });

  const r = await rpc("pegar_push", { p_trabalho: trabalho });
  const dados = r.ok ? ((await r.json()) as Trabalho | null) : null;
  if (!dados) return new Response("Envio não encontrado", { status: 404 });

  setVapidDetails("mailto:contato@cerquita.app", dados.publica, dados.privada);
  const carga = JSON.stringify({ titulo: dados.titulo, corpo: dados.corpo ?? "", link: dados.link ?? "/" });
  const descartadas: string[] = [];
  await Promise.all(dados.subs.map(async (s) => {
    try {
      await sendNotification(s, carga, { TTL: 60 * 60 * 24, urgency: "high" });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) descartadas.push(s.endpoint);
    }
  }));
  // Aparelhos que o navegador já descartou deixam de receber
  await Promise.all(descartadas.map((endpoint) => rpc("remover_push", { p_endpoint: endpoint, p_segredo: trabalho }).catch(() => undefined)));
  return Response.json({ enviadas: dados.subs.length - descartadas.length, descartadas: descartadas.length });
}
