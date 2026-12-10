// Inicialização: usuário logado, menu, navegação por hash e busca global
const APP = { usuario: null, mapaLeaflet: null };

const MENU = [
  { id: "painel", nome: "Painel", ico: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>' },
  { id: "terminais", nome: "Terminais", ico: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M9 6h6M9 15h.01M12 15h.01M15 15h.01M9 18h.01M12 18h.01M15 18h.01"/>' },
  { id: "chips", nome: "Chips IoT", ico: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h6v6H9z"/>' },
  { id: "vinculos", nome: "Vínculos", ico: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>' },
  { id: "movimentacoes", nome: "Movimentações", ico: '<path d="M7 7h13l-4-4M17 17H4l4 4"/>' },
  { id: "consumo", nome: "Consumo de dados", ico: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>' },
  { id: "mapa", nome: "Mapa", ico: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>' },
  { id: "auditoria", nome: "Auditoria", ico: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>', admin: true },
];

function montarMenu() {
  const nav = document.getElementById("nav");
  nav.innerHTML = MENU.filter((m) => !m.admin || APP.usuario.perfil === "admin").map((m) => `
    <button data-tela="${m.id}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${m.ico}</svg>
      ${m.nome}
    </button>`).join("");
  nav.querySelectorAll("button").forEach((b) => (b.onclick = () => (location.hash = b.dataset.tela)));
}

async function navegar() {
  const id = location.hash.slice(1) || "painel";
  const tela = TELAS[id] || TELAS.painel;
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("ativo", b.dataset.tela === id));
  if (APP.mapaLeaflet) { APP.mapaLeaflet.remove(); APP.mapaLeaflet = null; }
  const el = document.getElementById("conteudo");
  el.innerHTML = '<p class="muted">Carregando…</p>';
  try {
    await tela(el);
  } catch (err) {
    el.innerHTML = `<div class="aviso erro">${UI.esc(err.message)}</div>`;
  }
}

function configurarBusca() {
  const input = document.getElementById("busca");
  const caixa = document.getElementById("busca-resultados");
  let timer;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const q = input.value.trim();
      if (q.replace(/\s/g, "").length < 3) return caixa.classList.add("hidden");
      const res = await API.get("/busca?q=" + encodeURIComponent(q));
      caixa.innerHTML = res.length
        ? res.map((r) => `<button data-tipo="${r.tipo}" data-id="${r.id}">
            <span class="mono">${UI.esc(r.titulo)}</span><span class="muted">${UI.esc(r.detalhe)}</span></button>`).join("")
        : '<div class="vazio">Nada encontrado</div>';
      caixa.classList.remove("hidden");
      caixa.querySelectorAll("button").forEach((b) => (b.onclick = () => {
        caixa.classList.add("hidden");
        input.value = "";
        b.dataset.tipo === "terminal" ? TELAS.abrirTerminal(+b.dataset.id) : TELAS.abrirChip(+b.dataset.id);
      }));
    }, 250);
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".busca")) caixa.classList.add("hidden"); });
}

(async function iniciar() {
  APP.usuario = await API.get("/me");
  document.getElementById("usuario-nome").textContent = APP.usuario.nome;
  document.getElementById("usuario-perfil").textContent = APP.usuario.perfil;
  document.getElementById("btn-sair").onclick = async () => { await API.post("/logout"); location.href = "/"; };
  montarMenu();
  configurarBusca();
  window.addEventListener("hashchange", navegar);
  navegar();
})();
