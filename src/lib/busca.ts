// Busca tolerante: ignora acentos e maiúsculas, entende sinônimos (em português e espanhol)
// e procura também nos nomes dos serviços e das encomendas.

/** Palavras que levam a cada categoria (pelo slug). Já normalizadas: sem acento, minúsculas. */
const SINONIMOS: Record<string, string[]> = {
  unhas: ["unha", "manicure", "manicura", "pedicure", "pedicura", "esmalte", "esmaltacao", "gel", "alongamento", "fibra", "cutilagem", "nail", "una", "unas", "podologia", "pe e mao"],
  cabelo: ["cabelo", "cabeleireiro", "cabeleireira", "salao", "peluqueria", "peluquero", "peluquera", "pelo", "corte", "cortar", "barba", "barbeiro", "barbearia", "barberia", "escova", "progressiva", "alisamento", "tintura", "coloracao", "mecha", "luzes", "reflexo", "penteado", "tranca", "trenza", "hidratacao", "hair"],
  massagem: ["massagem", "massagista", "masaje", "masajista", "massoterapia", "relaxante", "drenagem", "linfatica", "shiatsu", "reflexologia", "pedras quentes", "spa"],
  depilacao: ["depilacao", "depilacion", "depilar", "cera", "laser", "buco", "virilha", "axila", "perna"],
  maquiagem: ["maquiagem", "maquiadora", "maquillaje", "make", "makeup", "sobrancelha", "ceja", "cejas", "design de sobrancelha", "cilios", "pestana", "pestanas", "estetica", "limpeza de pele", "facial", "noiva"],
  casa: ["casa", "reparo", "conserto", "arreglo", "reparacion", "eletricista", "electricista", "encanador", "fontanero", "hidraulica", "vazamento", "pintor", "pintura", "marido de aluguel", "montagem", "moveis", "faxina", "diarista", "limpeza", "limpieza", "chaveiro", "cerrajero", "ar condicionado", "instalacao", "instalacion", "tomada", "chuveiro", "jardinagem", "jardinero", "dedetizacao"],
  doces: ["doce", "doces", "dulce", "dulces", "bolo", "tarta", "torta", "pastel", "brigadeiro", "docinho", "beijinho", "confeitaria", "confeiteira", "reposteria", "cupcake", "chocolate", "bombom", "bombon", "sobremesa", "postre", "festa", "aniversario", "cumpleanos", "trufa", "pudim", "brownie"],
  comida: ["comida", "marmita", "quentinha", "almoco", "jantar", "refeicao", "salgado", "salgadinho", "coxinha", "empada", "pizza", "lanche", "congelado", "vianda", "cocina", "cozinheira", "chef", "caseira", "fitness", "vegana", "vegetariana", "feijoada", "pao", "padaria"],
  pets: ["pet", "pets", "cachorro", "cao", "perro", "gato", "banho", "tosa", "banho e tosa", "passeador", "passear", "dog walker", "adestramento", "adestrador", "pet sitter", "mascota", "veterinario"],
  aulas: ["aula", "aulas", "clase", "clases", "professor", "professora", "profesor", "reforco", "escolar", "ingles", "espanhol", "idioma", "matematica", "musica", "violao", "guitarra", "piano", "canto", "yoga", "pilates", "personal", "treino", "entrenador", "redacao", "vestibular"],
  outros: [],
};

const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "para", "pra", "com", "e", "o", "a", "os", "as", "um", "uma", "em", "no", "na", "la", "el", "los", "las", "y", "en", "por", "con", "que", "quero", "preciso", "busco", "alguem"]);

export function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

/** Uma palavra bate com outra se forem iguais ou uma for o começo da outra (corte ≈ cortes, unha ≈ unhas). */
function bate(palavraBusca: string, palavraTexto: string): boolean {
  if (palavraBusca.length < 3) return palavraBusca === palavraTexto;
  return palavraTexto.startsWith(palavraBusca) || (palavraTexto.length >= 4 && palavraBusca.startsWith(palavraTexto));
}

export type ItemBusca = { textos: (string | null | undefined)[]; categoriaSlug?: string | null };

/**
 * Pontua um profissional para uma busca. 0 = não aparece.
 * Cada palavra da busca que encontra algo soma pontos; nome e serviços valem mais que sinônimos.
 */
export function pontuar(busca: string, item: ItemBusca): number {
  const termos = normalizar(busca).split(" ").filter((p) => p && !PALAVRAS_VAZIAS.has(p));
  if (termos.length === 0) return 1;
  const palavrasTexto = normalizar(item.textos.filter(Boolean).join(" ")).split(" ");
  const sinonimos = (SINONIMOS[item.categoriaSlug ?? ""] ?? []).flatMap((s) => s.split(" "));
  const frase = normalizar(busca);
  let pontos = 0;
  for (const t of termos) {
    if (palavrasTexto.some((p) => bate(t, p))) pontos += 3;
    else if (sinonimos.some((s) => bate(t, s))) pontos += 2;
  }
  // Expressões de mais de uma palavra ("banho e tosa", "pe e mao")
  for (const s of SINONIMOS[item.categoriaSlug ?? ""] ?? []) if (s.includes(" ") && frase.includes(s)) pontos += 2;
  return pontos;
}
