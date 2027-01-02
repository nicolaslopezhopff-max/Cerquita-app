/** Quantas telas à vista pedem o menu inferior. As telas avisam (Casca) e o menu, no layout, escuta. */
let telas = 0;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((o) => o());

export function pedirMenu() {
  telas++; avisar();
  return () => { telas--; avisar(); };
}
export function observarMenu(o: () => void) {
  ouvintes.add(o);
  return () => { ouvintes.delete(o); };
}
export const temMenu = () => telas > 0;
