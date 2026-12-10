// Tela: Chips IoT (cadastro com validação de ICCID, listagem e detalhe)
window.TELAS = window.TELAS || {};

// Mesma validação do backend: 20 dígitos, começa com 89, dígito Luhn
function validarICCID(valor) {
  const n = (valor || "").replace(/\D/g, "");
  if (n.length !== 20) return `O ICCID deve ter 20 dígitos (digitados: ${n.length}).`;
  if (!n.startsWith("89")) return "O ICCID deve começar com 89.";
  let soma = 0;
  [...n].reverse().forEach((c, i) => {
    let d = +c;
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    soma += d;
  });
  return soma % 10 === 0 ? null : "Dígito verificador inválido — confira a digitação.";
}

TELAS.chips = async function (el) {
  el.innerHTML = `
    <div class="page-head">
      <div><h1>Chips IoT</h1><p>Chips da operadora, plano de dados e terminal em que estão instalados</p></div>
      <button class="btn" id="novo">+ Novo chip</button>
    </div>
    <div class="card">
      <div class="filtros">
        <input id="f-q" placeholder="ICCID, linha ou nº de série">
        <select id="f-status"><option value="">Todos os status</option>
          <option value="ativo">Ativo</option><option value="estoque">Em estoque</option>
          <option value="bloqueado">Bloqueado</option><option value="cancelado">Cancelado</option></select>
      </div>
      <div class="tabela-wrap"><table>
        <thead><tr><th>ICCID</th><th>Status</th><th>Plano</th><th>Terminal</th><th>Último consumo</th><th>Lote</th></tr></thead>
        <tbody id="lista"></tbody>
      </table></div>
    </div>`;

  const carregar = async () => {
    const p = new URLSearchParams();
    const q = el.querySelector("#f-q").value.replace(/\s/g, "");
    if (q) p.set("q", q);
    if (el.querySelector("#f-status").value) p.set("status", el.querySelector("#f-status").value);
    const lista = await API.get("/chips?" + p);
    el.querySelector("#lista").innerHTML = lista.length ? lista.map((c) => {
      const pct = c.franquia_mb && c.ult_mb_usado != null ? Math.round((c.ult_mb_usado / c.franquia_mb) * 1000) / 10 : null;
      return `<tr>
        <td><button class="btn-link" data-abrir="${c.id}">${UI.iccid(c.iccid)}</button></td>
        <td>${UI.badge(c.status)}</td>
        <td>${UI.esc(c.plano_nome || "—")}</td>
        <td>${c.numero_serie ? `<span class="mono">${UI.esc(c.numero_serie)}</span>` : '<span class="muted">sem terminal</span>'}</td>
        <td>${c.ult_competencia ? `${UI.barra(pct)}<span class="muted" style="font-size:12px">${UI.mb(c.ult_mb_usado)} em ${UI.mes(c.ult_competencia)}</span>` : "—"}</td>
        <td class="mono">${UI.esc(c.lote || "—")}</td>
      </tr>`;
    }).join("") : '<tr><td colspan="6" class="vazio">Nenhum chip encontrado</td></tr>';
    el.querySelectorAll("[data-abrir]").forEach((b) => (b.onclick = () => TELAS.abrirChip(+b.dataset.abrir, carregar)));
  };

  el.querySelector("#novo").onclick = () => TELAS.formChip(null, carregar);
  let t;
  el.querySelectorAll(".filtros input, .filtros select").forEach((i) =>
    i.addEventListener("input", () => { clearTimeout(t); t = setTimeout(carregar, 200); }));
  await carregar();
};

TELAS.formChip = async function (chip, depois) {
  const [planos, clientes] = await Promise.all([API.get("/planos"), API.get("/clientes")]);
  const c = chip || { status: "estoque", operadora: "Vivo Empresas" };
  const admin = APP.usuario.perfil === "admin";
  const status = ["estoque", "ativo", "bloqueado", ...(admin || c.status === "cancelado" ? ["cancelado"] : [])];

  const ov = UI.modal({
    titulo: chip ? "Editar chip" : "Novo chip",
    corpo: `
      <div class="form-grid">
        <label class="full">ICCID *
          <input name="iccid" value="${UI.esc(c.iccid || "")}" required class="mono" inputmode="numeric" placeholder="89551082157046694399">
          <span class="ajuda" data-iccid-msg>20 dígitos impressos no cartão/chip, começando com 89.</span>
        </label>
        <label>Número da linha <input name="msisdn" value="${UI.esc(c.msisdn || "")}" placeholder="Opcional"></label>
        <label>Operadora <input name="operadora" value="${UI.esc(c.operadora || "")}"></label>
        <label>Lote <input name="lote" value="${UI.esc(c.lote || "")}" class="mono"></label>
        <label>Fabricação <input name="data_fabricacao" type="month" value="${UI.esc(c.data_fabricacao || "")}"></label>
        <label>Plano / franquia <select name="plano_id">${UI.opcoes(planos, c.plano_id, (p) => `${p.nome} (${p.franquia_mb} MB)`)}</select></label>
        <label>Status <select name="status">${status.map((s) =>
          `<option value="${s}" ${c.status === s ? "selected" : ""}>${s === "estoque" ? "Em estoque" : UI.ROTULOS[s]}</option>`).join("")}</select>
          ${admin ? "" : '<span class="ajuda">Cancelamento: somente administrador.</span>'}
        </label>
        <label class="full">Empresa contratante <select name="cliente_id">${UI.opcoes(clientes, c.cliente_id)}</select></label>
        <label class="full">Observações <textarea name="observacoes">${UI.esc(c.observacoes || "")}</textarea></label>
        <div class="aviso info full">🔒 PIN e PUK <strong>não</strong> são cadastrados. Guarde o cartão físico em local seguro.</div>
      </div>`,
    onSalvar: async (dados) => {
      const erro = validarICCID(dados.iccid);
      if (erro) throw new Error(erro);
      dados.iccid = dados.iccid.replace(/\D/g, "");
      chip ? await API.put(`/chips/${chip.id}`, dados) : await API.post("/chips", dados);
      UI.toast(chip ? "Chip atualizado" : "Chip cadastrado");
      depois && depois();
    },
  });

  // Validação ao vivo enquanto digita
  const inp = ov.querySelector("[name=iccid]");
  const msg = ov.querySelector("[data-iccid-msg]");
  inp.addEventListener("input", () => {
    const n = inp.value.replace(/\D/g, "");
    if (!n) return;
    const erro = validarICCID(n);
    msg.className = erro ? "erro-campo" : "ajuda";
    msg.style.color = erro ? "" : "var(--ok)";
    msg.textContent = erro || "✓ ICCID válido";
  });
};

TELAS.abrirChip = async function (id, aoMudar) {
  const c = await API.get(`/chips/${id}`);
  const recarregar = () => { aoMudar && aoMudar(); TELAS.abrirChip(id, aoMudar); };
  const admin = APP.usuario.perfil === "admin";
  const vAtivo = c.vinculos.find((v) => !v.removido_em);
  const max = Math.max(c.franquia_mb || 1, ...c.consumo.map((x) => x.mb_usado));

  const ov = UI.drawer(`
    <section style="display:flex;justify-content:space-between;align-items:flex-start">
      <div>
        <div class="muted" style="font-size:12px">CHIP IoT · ${UI.esc(c.operadora)}</div>
        <h1 style="font-size:19px">${UI.iccid(c.iccid)}</h1>
        <div style="margin-top:6px">${UI.badge(c.status)}</div>
      </div>
      <button class="fechar" data-fechar>×</button>
    </section>
    <section style="display:flex;gap:8px;flex-wrap:wrap">
      ${vAtivo ? '<button class="btn sec" data-acao="desv">Desvincular</button>' : '<button class="btn" data-acao="vinc">Vincular a terminal</button>'}
      <button class="btn sec" data-acao="loc" ${c.status !== "ativo" ? "disabled" : ""}>Consultar torre</button>
      <button class="btn sec" data-acao="edit">Editar</button>
      ${admin ? '<button class="btn sec" data-acao="del" style="color:var(--danger)">Excluir</button>' : ""}
    </section>
    <section>
      <h3>Dados</h3>
      <dl class="lista-chave">
        <dt>Terminal atual</dt><dd>${c.numero_serie ? `<button class="btn-link mono" data-term="${c.terminal_id}">${UI.esc(c.numero_serie)}</button>` : "Sem terminal"}</dd>
        <dt>Linha</dt><dd>${UI.esc(c.msisdn || "—")}</dd>
        <dt>Plano</dt><dd>${UI.esc(c.plano_nome ? `${c.plano_nome}` : "—")}</dd>
        <dt>Contratante</dt><dd>${UI.esc(c.cliente_nome || "—")}</dd>
        <dt>Lote / fabricação</dt><dd class="mono">${UI.esc(c.lote || "—")} · ${UI.esc(c.data_fabricacao || "—")}</dd>
        <dt>Observações</dt><dd>${UI.esc(c.observacoes || "—")}</dd>
      </dl>
    </section>
    <section>
      <h3>Última posição pela torre</h3>
      ${c.torre ? `<dl class="lista-chave">
        <dt>Torre (ERB)</dt><dd>${UI.esc(c.torre)}</dd>
        <dt>Coordenadas</dt><dd class="mono">${c.lat}, ${c.lng} (±${c.precisao_m} m)</dd>
        <dt>Leitura</dt><dd>${UI.data(c.loc_data_hora)}</dd></dl>` : '<p class="muted">Ainda sem leitura de torre.</p>'}
    </section>
    <section>
      <h3>Consumo mensal ${c.franquia_mb ? `<span class="muted" style="font-weight:400">· franquia ${c.franquia_mb} MB</span>` : ""}</h3>
      ${c.consumo.length ? `<div class="barras-mes">${c.consumo.map((x) => {
        const pct = x.franquia_mb_no_mes ? x.mb_usado / x.franquia_mb_no_mes : 0;
        const cor = x.mb_usado === 0 ? "var(--muted)" : pct >= 1 ? "var(--danger)" : pct >= 0.8 ? "var(--warn)" : "var(--primary)";
        return `<div class="col"><span class="v">${x.mb_usado.toLocaleString("pt-BR")}</span>
          <div class="b" style="height:${(x.mb_usado / max) * 100}%;background:${cor}"></div>
          <span class="lab">${UI.mes(x.competencia)}</span></div>`;
      }).join("")}</div>` : '<p class="muted">Sem consumo importado.</p>'}
    </section>
    <section>
      <h3>Histórico de terminais</h3>
      ${c.vinculos.length ? `<ul class="timeline">${c.vinculos.map((v) => `
        <li class="${v.removido_em ? "fim" : ""}">
          <div class="mono">${UI.esc(v.numero_serie)} ${v.removido_em ? "" : UI.badge("ativo")}</div>
          <div class="quando">Instalado ${UI.data(v.instalado_em)} por ${UI.esc(v.instalado_por_nome || "—")}</div>
          ${v.removido_em ? `<div class="quando">Removido ${UI.data(v.removido_em)} · ${UI.esc(v.motivo_remocao || "")}</div>` : ""}
        </li>`).join("")}</ul>` : '<p class="muted">Nunca foi instalado.</p>'}
    </section>`);

  const acoes = {
    vinc: () => TELAS.modalVincular({ chipId: c.id, depois: recarregar }),
    desv: () => TELAS.modalDesvincular(vAtivo, recarregar),
    edit: () => TELAS.formChip(c, recarregar),
    loc: async () => {
      try {
        const r = await API.post(`/chips/${c.id}/localizar`);
        UI.toast(`Torre: ${r.torre}`);
        recarregar();
      } catch (e) { UI.toast(e.message, "erro"); }
    },
    del: async () => {
      if (!(await UI.confirmar("Excluir chip", `Excluir o chip ${UI.iccid(c.iccid)}?`, "Excluir"))) return;
      try { await API.del(`/chips/${c.id}`); UI.toast("Chip excluído"); ov.remove(); aoMudar && aoMudar(); }
      catch (e) { UI.toast(e.message, "erro"); }
    },
  };
  ov.querySelectorAll("[data-acao]").forEach((b) => (b.onclick = acoes[b.dataset.acao]));
  ov.querySelector("[data-term]")?.addEventListener("click", (e) => TELAS.abrirTerminal(+e.currentTarget.dataset.term));
};
