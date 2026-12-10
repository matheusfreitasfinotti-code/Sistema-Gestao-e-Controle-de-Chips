// Tela: Vínculos terminal ↔ chip (com histórico)
window.TELAS = window.TELAS || {};

TELAS.vinculos = async function (el) {
  el.innerHTML = `
    <div class="page-head">
      <div><h1>Vínculos terminal ↔ chip</h1><p>Instale um chip em um terminal ou encerre um vínculo. Todo o histórico fica registrado.</p></div>
    </div>

    <div class="card card-pad" style="margin-bottom:18px">
      <h2 style="margin-bottom:14px">Novo vínculo</h2>
      <form id="form-vinc">
        <div class="vinculo-box">
          <label>Terminal (ativo e sem chip)<select name="terminal_id" required></select></label>
          <div class="seta">⇄</div>
          <label>Chip (livre, não cancelado/bloqueado)<select name="chip_id" required></select></label>
        </div>
        <div style="display:flex;gap:14px;align-items:end;margin-top:14px;flex-wrap:wrap">
          <label style="max-width:240px">Data da instalação <input type="datetime-local" name="instalado_em"></label>
          <button class="btn" type="submit">Vincular</button>
          <span class="muted" style="font-size:12.5px">Responsável: <strong>${UI.esc(APP.usuario.nome)}</strong> (usuário logado)</span>
        </div>
        <div id="erro-vinc" class="aviso erro hidden" style="margin-top:12px"></div>
        <ul class="check-regras">
          <li>Um chip só pode estar em um terminal por vez — e um terminal só pode ter um chip.</li>
          <li>Chip em estoque passa automaticamente para <strong>ativo</strong> ao ser instalado.</li>
          <li>Ao desvincular, o motivo e o responsável ficam no histórico.</li>
        </ul>
      </form>
    </div>

    <div class="card">
      <div class="card-head"><h2>Histórico de vínculos</h2>
        <label style="display:flex;align-items:center;gap:6px;font-weight:500"><input type="checkbox" id="so-ativos" style="width:auto"> Só ativos</label>
      </div>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Terminal</th><th>Chip (ICCID)</th><th>Instalação</th><th>Remoção</th><th>Motivo</th><th></th></tr></thead>
        <tbody id="lista"></tbody>
      </table></div>
    </div>`;

  const form = el.querySelector("#form-vinc");

  const carregarOpcoes = async () => {
    const [terms, chips] = await Promise.all([API.get("/terminais?status=ativo&sem_chip=1"), API.get("/chips?livres=1")]);
    form.terminal_id.innerHTML = UI.opcoes(terms, null, (t) => `${t.numero_serie} · ${UI.ROTULOS[t.localizacao_atual]}`, (t) => t.id,
      terms.length ? "Selecione o terminal…" : "Nenhum terminal disponível");
    form.chip_id.innerHTML = UI.opcoes(chips, null, (c) => `${c.iccid} · ${c.status === "estoque" ? "em estoque" : c.status}`, (c) => c.id,
      chips.length ? "Selecione o chip…" : "Nenhum chip livre");
  };

  const carregarLista = async () => {
    const lista = await API.get("/vinculos" + (el.querySelector("#so-ativos").checked ? "?ativos=1" : ""));
    el.querySelector("#lista").innerHTML = lista.length ? lista.map((v) => `
      <tr>
        <td class="mono"><button class="btn-link mono" data-term="${v.terminal_id}">${UI.esc(v.numero_serie)}</button></td>
        <td><button class="btn-link" data-chip="${v.chip_id}">${UI.iccid(v.iccid)}</button></td>
        <td>${UI.data(v.instalado_em)}<div class="muted" style="font-size:12px">${UI.esc(v.instalado_por_nome || "")}</div></td>
        <td>${v.removido_em ? `${UI.data(v.removido_em)}<div class="muted" style="font-size:12px">${UI.esc(v.removido_por_nome || "")}</div>` : UI.badge("ativo")}</td>
        <td>${UI.esc(v.motivo_remocao || "—")}</td>
        <td class="num">${v.removido_em ? "" : `<button class="btn sec peq" data-desv="${v.id}">Desvincular</button>`}</td>
      </tr>`).join("") : '<tr><td colspan="6" class="vazio">Nenhum vínculo</td></tr>';
    el.querySelectorAll("[data-term]").forEach((b) => (b.onclick = () => TELAS.abrirTerminal(+b.dataset.term)));
    el.querySelectorAll("[data-chip]").forEach((b) => (b.onclick = () => TELAS.abrirChip(+b.dataset.chip)));
    el.querySelectorAll("[data-desv]").forEach((b) => (b.onclick = () =>
      TELAS.modalDesvincular(lista.find((v) => v.id === +b.dataset.desv), atualizar)));
  };

  const atualizar = () => Promise.all([carregarOpcoes(), carregarLista()]);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = el.querySelector("#erro-vinc");
    erro.classList.add("hidden");
    try {
      const r = await API.post("/vinculos", Object.fromEntries(new FormData(form)));
      UI.toast(`Chip ${r.iccid} vinculado ao terminal ${r.numero_serie}`);
      form.reset();
      atualizar();
    } catch (err) {
      erro.textContent = err.message;
      erro.classList.remove("hidden");
    }
  });
  el.querySelector("#so-ativos").onchange = carregarLista;
  await atualizar();
};

// Modal de vínculo (usado a partir do terminal, do chip ou do painel)
TELAS.modalVincular = async function ({ terminalId, chipId, depois }) {
  const [terms, chips] = await Promise.all([API.get("/terminais?status=ativo&sem_chip=1"), API.get("/chips?livres=1")]);
  UI.modal({
    titulo: "Vincular chip ao terminal",
    corpo: `
      <div class="form-grid">
        <label class="full">Terminal <select name="terminal_id" required>${UI.opcoes(terms, terminalId, (t) => `${t.numero_serie} · ${UI.ROTULOS[t.localizacao_atual]}`)}</select></label>
        <label class="full">Chip <select name="chip_id" required>${UI.opcoes(chips, chipId, (c) => `${c.iccid} · ${c.status}`)}</select></label>
        <label class="full">Data da instalação <input type="datetime-local" name="instalado_em"><span class="ajuda">Em branco = agora.</span></label>
      </div>`,
    textoBotao: "Vincular",
    onSalvar: async (d) => {
      const r = await API.post("/vinculos", d);
      UI.toast(`Chip vinculado ao terminal ${r.numero_serie}`);
      depois && depois();
    },
  });
};

TELAS.modalDesvincular = function (v, depois) {
  UI.modal({
    titulo: "Desvincular chip",
    corpo: `
      <p style="margin-top:0">Encerrar o vínculo do chip ${UI.iccid(v.iccid)} com o terminal <strong class="mono">${UI.esc(v.numero_serie)}</strong>?</p>
      <label>Motivo *
        <select name="motivo" required>
          <option value="">Selecione…</option>
          <option>Troca de terminal</option><option>Chip com defeito</option>
          <option>Terminal devolvido pelo cliente</option><option>Cancelamento do chip</option><option>Outro</option>
        </select>
      </label>`,
    textoBotao: "Desvincular",
    onSalvar: async (d) => {
      await API.post(`/vinculos/${v.id}/remover`, d);
      UI.toast("Vínculo encerrado");
      depois && depois();
    },
  });
};
