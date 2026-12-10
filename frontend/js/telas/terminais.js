// Tela: Terminais (cadastro, listagem e detalhe)
window.TELAS = window.TELAS || {};

TELAS.terminais = async function (el) {
  el.innerHTML = `
    <div class="page-head">
      <div><h1>Terminais</h1><p>Maquininhas de pagamento, status e localização atual</p></div>
      <button class="btn" id="novo">+ Novo terminal</button>
    </div>
    <div class="card">
      <div class="filtros">
        <input id="f-q" placeholder="Nº de série ou ICCID">
        <select id="f-loc"><option value="">Todas as localizações</option>
          <option value="estoque">Estoque</option><option value="rua">Na rua</option><option value="manutencao">Manutenção</option></select>
        <select id="f-status"><option value="">Todos os status</option>
          <option value="ativo">Ativo</option><option value="inativo">Inativo</option>
          <option value="extraviado">Extraviado</option><option value="descartado">Descartado</option></select>
        <label style="display:flex;align-items:center;gap:6px;font-weight:500"><input type="checkbox" id="f-semchip" style="width:auto"> Sem chip</label>
      </div>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Nº de série</th><th>Modelo</th><th>Status</th><th>Localização</th><th>Chip (ICCID)</th><th></th></tr></thead>
        <tbody id="lista"></tbody>
      </table></div>
    </div>`;

  const carregar = async () => {
    const p = new URLSearchParams();
    const q = el.querySelector("#f-q").value.trim();
    if (q) p.set("q", q.replace(/\s/g, ""));
    if (el.querySelector("#f-loc").value) p.set("localizacao", el.querySelector("#f-loc").value);
    if (el.querySelector("#f-status").value) p.set("status", el.querySelector("#f-status").value);
    if (el.querySelector("#f-semchip").checked) p.set("sem_chip", "1");
    const lista = await API.get("/terminais?" + p);
    el.querySelector("#lista").innerHTML = lista.length ? lista.map((t) => `
      <tr>
        <td><button class="btn-link mono" data-abrir="${t.id}">${UI.esc(t.numero_serie)}</button></td>
        <td>${UI.esc(t.fabricante ? `${t.fabricante} ${t.modelo}` : "—")}</td>
        <td>${UI.badge(t.status)}</td>
        <td>${UI.badge(t.localizacao_atual)}</td>
        <td>${t.iccid ? UI.iccid(t.iccid) : '<span class="muted">sem chip</span>'}</td>
        <td class="num"><button class="btn sec peq" data-abrir="${t.id}">Detalhes</button></td>
      </tr>`).join("") : '<tr><td colspan="6" class="vazio">Nenhum terminal encontrado</td></tr>';
    el.querySelectorAll("[data-abrir]").forEach((b) => (b.onclick = () => TELAS.abrirTerminal(+b.dataset.abrir, carregar)));
  };

  el.querySelector("#novo").onclick = () => TELAS.formTerminal(null, carregar);
  let t;
  el.querySelectorAll(".filtros input, .filtros select").forEach((i) =>
    i.addEventListener("input", () => { clearTimeout(t); t = setTimeout(carregar, 200); }));
  await carregar();
};

// Formulário de cadastro/edição
TELAS.formTerminal = async function (terminal, depois) {
  const modelos = await API.get("/modelos");
  const t = terminal || { status: "ativo" };
  const ov = UI.modal({
    titulo: terminal ? "Editar terminal" : "Novo terminal",
    corpo: `
      <div class="form-grid">
        <label class="full">Número de série *
          <input name="numero_serie" value="${UI.esc(t.numero_serie || "")}" required class="mono" placeholder="Ex.: 1850-D195-00731">
          <span class="ajuda">Identificador único impresso na etiqueta do terminal.</span>
        </label>
        <label>Modelo
          <select name="modelo_id">${UI.opcoes(modelos, t.modelo_id, (m) => `${m.fabricante} ${m.modelo}`)}</select>
          <button type="button" class="btn-link" data-novo-modelo style="font-size:12px;font-weight:500">+ cadastrar modelo</button>
        </label>
        <label>Status
          <select name="status">${["ativo", "inativo", "extraviado", "descartado"].map((s) =>
            `<option value="${s}" ${t.status === s ? "selected" : ""}>${UI.ROTULOS[s]}</option>`).join("")}</select>
        </label>
        <label class="full">Observações <textarea name="observacoes">${UI.esc(t.observacoes || "")}</textarea></label>
        ${terminal ? "" : '<p class="ajuda full" style="margin:0">O terminal entra com localização <strong>Estoque</strong>. Use "Movimentar" para enviá-lo à rua ou à manutenção.</p>'}
      </div>`,
    onSalvar: async (dados) => {
      terminal ? await API.put(`/terminais/${terminal.id}`, dados) : await API.post("/terminais", dados);
      UI.toast(terminal ? "Terminal atualizado" : "Terminal cadastrado");
      depois && depois();
    },
  });
  ov.querySelector("[data-novo-modelo]").onclick = () => UI.modal({
    titulo: "Novo modelo",
    corpo: `<div class="form-grid"><label>Fabricante <input name="fabricante" required></label><label>Modelo <input name="modelo" required></label></div>`,
    onSalvar: async (d) => {
      const r = await API.post("/modelos", d);
      const sel = ov.querySelector("[name=modelo_id]");
      sel.insertAdjacentHTML("beforeend", `<option value="${r.id}">${UI.esc(d.fabricante + " " + d.modelo)}</option>`);
      sel.value = r.id;
    },
  });
};

// Painel lateral com detalhes + histórico
TELAS.abrirTerminal = async function (id, aoMudar) {
  const t = await API.get(`/terminais/${id}`);
  const recarregar = () => { aoMudar && aoMudar(); TELAS.abrirTerminal(id, aoMudar); };
  const admin = APP.usuario.perfil === "admin";
  const vAtivo = t.vinculos.find((v) => !v.removido_em);

  const ov = UI.drawer(`
    <section style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div class="muted" style="font-size:12px">TERMINAL</div>
        <h1 class="mono" style="font-size:20px">${UI.esc(t.numero_serie)}</h1>
        <div style="margin-top:6px;display:flex;gap:6px">${UI.badge(t.status)} ${UI.badge(t.localizacao_atual)}</div>
      </div>
      <button class="fechar" data-fechar>×</button>
    </section>
    <section style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn" data-acao="mov">Movimentar</button>
      ${vAtivo ? '<button class="btn sec" data-acao="desv">Desvincular chip</button>' : '<button class="btn sec" data-acao="vinc">Vincular chip</button>'}
      <button class="btn sec" data-acao="edit">Editar</button>
      ${admin ? '<button class="btn sec" data-acao="del" style="color:var(--danger)">Excluir</button>' : ""}
    </section>
    <section>
      <h3>Dados</h3>
      <dl class="lista-chave">
        <dt>Modelo</dt><dd>${UI.esc(t.fabricante ? `${t.fabricante} ${t.modelo}` : "—")}</dd>
        <dt>Chip atual</dt><dd>${t.iccid ? `<button class="btn-link" data-chip="${t.chip_id}">${UI.iccid(t.iccid)}</button>` : "Sem chip"}</dd>
        <dt>Instalado em</dt><dd>${UI.data(t.instalado_em)}</dd>
        <dt>Observações</dt><dd>${UI.esc(t.observacoes || "—")}</dd>
        <dt>Cadastrado em</dt><dd>${UI.data(t.criado_em)}</dd>
      </dl>
    </section>
    <section>
      <h3>Histórico de chips</h3>
      ${t.vinculos.length ? `<ul class="timeline">${t.vinculos.map((v) => `
        <li class="${v.removido_em ? "fim" : ""}">
          <div>${UI.iccid(v.iccid)} ${v.removido_em ? "" : UI.badge("ativo")}</div>
          <div class="quando">Instalado ${UI.data(v.instalado_em)} por ${UI.esc(v.instalado_por_nome || "—")}</div>
          ${v.removido_em ? `<div class="quando">Removido ${UI.data(v.removido_em)} por ${UI.esc(v.removido_por_nome || "—")} · ${UI.esc(v.motivo_remocao || "")}</div>` : ""}
        </li>`).join("")}</ul>` : '<p class="muted">Nunca recebeu chip.</p>'}
    </section>
    <section>
      <h3>Movimentações</h3>
      ${t.movimentacoes.length ? `<ul class="timeline">${t.movimentacoes.map((m) => `
        <li>
          <div>${UI.badge(m.destino)} ${m.cliente_nome ? `· ${UI.esc(m.cliente_nome)}` : ""}</div>
          <div class="quando">${UI.data(m.data_hora)} · registrado por ${UI.esc(m.registrado_por_nome || "—")}${m.portador ? ` · com ${UI.esc(m.portador)}` : ""}</div>
          ${m.endereco ? `<div class="quando">${UI.esc(m.endereco)}</div>` : ""}
          ${m.lat != null ? `<div class="quando mono">${m.lat}, ${m.lng}</div>` : ""}
          ${m.observacao ? `<div class="quando">${UI.esc(m.observacao)}</div>` : ""}
        </li>`).join("")}</ul>` : '<p class="muted">Sem movimentações.</p>'}
    </section>`);

  const acoes = {
    mov: () => TELAS.modalMovimentar(t, recarregar),
    vinc: () => TELAS.modalVincular({ terminalId: t.id, depois: recarregar }),
    desv: () => TELAS.modalDesvincular(vAtivo, recarregar),
    edit: () => TELAS.formTerminal(t, recarregar),
    del: async () => {
      if (!(await UI.confirmar("Excluir terminal", `Excluir o terminal <strong>${UI.esc(t.numero_serie)}</strong>?`, "Excluir"))) return;
      try { await API.del(`/terminais/${t.id}`); UI.toast("Terminal excluído"); ov.remove(); aoMudar && aoMudar(); }
      catch (e) { UI.toast(e.message, "erro"); }
    },
  };
  ov.querySelectorAll("[data-acao]").forEach((b) => (b.onclick = acoes[b.dataset.acao]));
  ov.querySelector("[data-chip]")?.addEventListener("click", (e) => TELAS.abrirChip(+e.currentTarget.dataset.chip));
};
