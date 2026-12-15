"use client";

type Evento = { uid: string; titulo: string; inicio: string | Date; fim: string | Date; descricao?: string; local?: string };

const formatar = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escapar = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Baixa um arquivo .ics (abre o "Adicionar ao calendário" no iPhone e no Android) com lembrete 1 hora antes */
export function adicionarAoCalendario(e: Evento) {
  const linhas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Cerquita//PT-BR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@cerquita`,
    `DTSTAMP:${formatar(new Date())}`,
    `DTSTART:${formatar(new Date(e.inicio))}`,
    `DTEND:${formatar(new Date(e.fim))}`,
    `SUMMARY:${escapar(e.titulo)}`,
    e.descricao ? `DESCRIPTION:${escapar(e.descricao)}` : "",
    e.local ? `LOCATION:${escapar(e.local)}` : "",
    "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", `DESCRIPTION:${escapar(e.titulo)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean);
  const url = URL.createObjectURL(new Blob([linhas.join("\r\n")], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "cerquita.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
