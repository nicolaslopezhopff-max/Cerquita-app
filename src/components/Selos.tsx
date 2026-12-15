import type { Estatistica } from "@/lib/tipos";
import { plural, tempoResposta } from "@/lib/estatisticas";

const svg = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/** Selos de confiança: destaque do condomínio, confirmação na hora, tempo de resposta e experiência */
export function Selos({ est, confirmacaoAutomatica, experiencia }: {
  est?: Estatistica; confirmacaoAutomatica?: boolean; experiencia?: number | null;
}) {
  const resposta = tempoResposta(est?.resposta_min);
  if (!est?.destaque && !resposta && !confirmacaoAutomatica && !experiencia) return null;
  return (
    <div className="selos">
      {est?.destaque && <span className="selo selo-destaque">★ Destaque do condomínio</span>}
      {confirmacaoAutomatica && <span className="selo selo-neutro"><svg {...svg}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg> Confirmação na hora</span>}
      {resposta && <span className="selo selo-neutro"><svg {...svg}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg> {resposta}</span>}
      {!!experiencia && <span className="selo selo-neutro">{plural(experiencia, "ano", "anos")} de experiência</span>}
    </div>
  );
}

/** "3 vizinhos daqui já contrataram · 2 clientes voltaram" — prova social do próprio condomínio */
export function ProvaSocial({ est, curta }: { est?: Estatistica; curta?: boolean }) {
  if (!est) return null;
  const partes: string[] = [];
  if (est.vizinhos_do_condominio > 0) partes.push(plural(est.vizinhos_do_condominio, "vizinho daqui já contratou", "vizinhos daqui já contrataram"));
  if (est.clientes_que_voltaram > 0 && !curta) partes.push(plural(est.clientes_que_voltaram, "cliente voltou", "clientes voltaram"));
  if (!partes.length) return null;
  return <span className="prova-social">{partes.join(" · ")}</span>;
}
