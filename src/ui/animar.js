// Mensagens de estado ("Guardado.", "Exportado…"): quando o texto muda, aparecem suavemente
// (classe .aparece, estilos/app.css). A lista de notas (.contagem) fica de fora: muda a cada filtro.
const ESTADOS = '.def-estado, .aplicar-estado, .aviso-ok, .aviso-app';

export function animarEstados(raiz = document.body) {
  const vistos = new WeakMap(); // elemento → último texto, para não animar o mesmo texto duas vezes
  const tocar = (el) => {
    const texto = el.textContent.trim();
    if (!texto || vistos.get(el) === texto) { vistos.set(el, texto); return; }
    vistos.set(el, texto);
    el.classList.remove('aparece');
    void el.offsetWidth; // recomeça a animação
    el.classList.add('aparece');
  };
  new MutationObserver((mudancas) => {
    const alvos = new Set();
    for (const m of mudancas) {
      const no = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const el = no?.closest?.(ESTADOS);
      if (el) alvos.add(el);
    }
    alvos.forEach(tocar);
  }).observe(raiz, { childList: true, characterData: true, subtree: true });
}
