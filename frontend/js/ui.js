// Utilitários de interface: escape, formatação, badges, modal, drawer, toast
const UI = {
  esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  },

  data(v) {
    if (!v) return "—";
    const [d, h] = v.split(" ");
    const [a, m, dia] = d.split("-");
    return `${dia}/${m}/${a}` + (h ? ` ${h.slice(0, 5)}` : "");
  },

  mes(comp) {
    if (!comp) return "—";
    const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
    const [a, m] = comp.split("-");
    return `${nomes[+m - 1]}/${a.slice(2)}`;
  },

  mb(v) {
    return v == null ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
  },

  ROTULOS: {
    estoque: "Estoque", rua: "Na rua", manutencao: "Manutenção",
    ativo: "Ativo", inativo: "Inativo", extraviado: "Extraviado", descartado: "Descartado",
    bloqueado: "Bloqueado", cancelado: "Cancelado",
  },

  badge(valor) {
    return `<span class="badge b-${UI.esc(valor)}">${UI.esc(UI.ROTULOS[valor] || valor)}</span>`;
  },

  // ICCID formatado em blocos (igual ao impresso no chip)
  iccid(v) {
    return v ? `<span class="mono">${UI.esc(v.replace(/(\d{5})(?=\d)/g, "$1 "))}</span>` : "—";
  },

  barra(pct) {
    if (pct == null) return "—";
    const classe = pct >= 100 ? "critico" : pct >= 80 ? "alerta" : "";
    return `<div style="display:flex;align-items:center;gap:8px">
      <div class="barra ${classe}"><span style="width:${Math.min(pct, 100)}%"></span></div>
      <span class="mono" style="min-width:44px">${pct.toLocaleString("pt-BR")}%</span></div>`;
  },

  opcoes(lista, valorSel, rotulo = (x) => x.nome, valor = (x) => x.id, vazio = "Selecione…") {
    return `<option value="">${vazio}</option>` + lista.map((x) =>
      `<option value="${UI.esc(valor(x))}" ${String(valor(x)) === String(valorSel ?? "") ? "selected" : ""}>${UI.esc(rotulo(x))}</option>`).join("");
  },

  toast(msg, tipo = "") {
    const el = document.createElement("div");
    el.className = `toast ${tipo}`;
    el.textContent = msg;
    document.getElementById("toasts").appendChild(el);
    setTimeout(() => el.remove(), 4200);
  },

  // Modal com formulário. onSalvar(dadosDoForm) deve lançar erro para manter aberto.
  modal({ titulo, corpo, textoBotao = "Salvar", onSalvar, largura }) {
    const ov = document.createElement("div");
    ov.className = "overlay";
    ov.innerHTML = `
      <form class="modal" style="${largura ? `width:min(${largura}px,100%)` : ""}">
        <div class="modal-head"><h2>${titulo}</h2><button type="button" class="fechar" aria-label="Fechar">×</button></div>
        <div class="modal-body">${corpo}<div class="aviso erro hidden" data-erro style="margin-top:14px"></div></div>
        <div class="modal-foot">
          <button type="button" class="btn sec" data-cancelar>Cancelar</button>
          ${onSalvar ? `<button class="btn" type="submit">${textoBotao}</button>` : ""}
        </div>
      </form>`;
    const fechar = () => ov.remove();
    ov.querySelector(".fechar").onclick = fechar;
    ov.querySelector("[data-cancelar]").onclick = fechar;
    ov.addEventListener("mousedown", (e) => e.target === ov && fechar());
    const form = ov.querySelector("form");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const caixa = ov.querySelector("[data-erro]");
      caixa.classList.add("hidden");
      const btn = form.querySelector("[type=submit]");
      btn.disabled = true;
      try {
        await onSalvar(Object.fromEntries(new FormData(form)), form);
        fechar();
      } catch (err) {
        caixa.textContent = err.message;
        caixa.classList.remove("hidden");
      } finally {
        btn.disabled = false;
      }
    });
    document.body.appendChild(ov);
    form.querySelector("input:not([type=hidden]), select, textarea")?.focus();
    return ov;
  },

  drawer(html) {
    document.querySelector(".drawer-overlay")?.remove();
    const ov = document.createElement("div");
    ov.className = "overlay drawer-overlay";
    ov.innerHTML = `<aside class="drawer">${html}</aside>`;
    ov.addEventListener("mousedown", (e) => e.target === ov && ov.remove());
    ov.querySelectorAll("[data-fechar]").forEach((b) => (b.onclick = () => ov.remove()));
    document.body.appendChild(ov);
    return ov;
  },

  confirmar(titulo, mensagem, textoBotao = "Confirmar") {
    return new Promise((resolve) => {
      const ov = UI.modal({ titulo, corpo: `<p style="margin:0">${mensagem}</p>`, textoBotao, onSalvar: async () => resolve(true) });
      ov.querySelector("[data-cancelar]").addEventListener("click", () => resolve(false));
    });
  },

  icone: {
    alerta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
    offline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m2 2 20 20M8.5 16.5a5 5 0 0 1 7 0M2 8.8a15 15 0 0 1 4.2-2.7M10.7 5.1A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 5.2-2.8M16.9 11.1a10 10 0 0 1 2.1 1.8M12 20h.01"/></svg>',
  },
};
