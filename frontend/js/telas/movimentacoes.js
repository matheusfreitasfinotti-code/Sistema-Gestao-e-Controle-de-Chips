// Tela: Movimentações (estoque / rua / manutenção)
window.TELAS = window.TELAS || {};

TELAS.movimentacoes = async function (el) {
  el.innerHTML = `
    <div class="page-head">
      <div><h1>Movimentações</h1><p>Entradas e saídas dos terminais: estoque, rua e manutenção</p></div>
      <button class="btn" id="nova">+ Nova movimentação</button>
    </div>
    <div class="card"><div class="tabela-wrap"><table>
      <thead><tr><th>Data</th><th>Terminal</th><th>Destino</th><th>Cliente / portador</th><th>Coordenadas</th><th>Registrado por</th></tr></thead>
      <tbody id="lista"></tbody>
    </table></div></div>`;

  const carregar = async () => {
    const lista = await API.get("/movimentacoes");
    el.querySelector("#lista").innerHTML = lista.length ? lista.map((m) => `
      <tr>
        <td>${UI.data(m.data_hora)}</td>
        <td><button class="btn-link mono" data-term="${m.terminal_id}">${UI.esc(m.numero_serie)}</button></td>
        <td>${UI.badge(m.destino)}</td>
        <td>${UI.esc(m.cliente_nome || "")}${m.cliente_nome && m.portador ? "<br>" : ""}<span class="muted">${UI.esc(m.portador || "")}</span>${!m.cliente_nome && !m.portador ? "—" : ""}</td>
        <td class="mono" style="font-size:12px">${m.lat != null ? `${m.lat}, ${m.lng}` : "—"}</td>
        <td>${UI.esc(m.registrado_por_nome || "—")}</td>
      </tr>`).join("") : '<tr><td colspan="6" class="vazio">Nenhuma movimentação</td></tr>';
    el.querySelectorAll("[data-term]").forEach((b) => (b.onclick = () => TELAS.abrirTerminal(+b.dataset.term, carregar)));
  };

  el.querySelector("#nova").onclick = () => TELAS.modalMovimentar(null, carregar);
  await carregar();
};

TELAS.modalMovimentar = async function (terminal, depois) {
  const [terms, clientes] = await Promise.all([API.get("/terminais"), API.get("/clientes")]);
  const movimentaveis = terms.filter((t) => !["descartado", "extraviado"].includes(t.status));
  const ov = UI.modal({
    titulo: terminal ? `Movimentar ${UI.esc(terminal.numero_serie)}` : "Nova movimentação",
    largura: 640,
    corpo: `
      <div class="form-grid">
        ${terminal ? `<input type="hidden" name="terminal_id" value="${terminal.id}">` : `
        <label class="full">Terminal <select name="terminal_id" required>${UI.opcoes(movimentaveis, null,
          (t) => `${t.numero_serie} · hoje: ${UI.ROTULOS[t.localizacao_atual]}${t.iccid ? "" : " · sem chip"}`)}</select></label>`}
        <label>Destino *
          <select name="destino" required>
            <option value="rua">Na rua (cliente/vendedor)</option>
            <option value="estoque">Estoque</option>
            <option value="manutencao">Manutenção</option>
          </select>
        </label>
        <label>Data/hora <input type="datetime-local" name="data_hora"><span class="ajuda">Em branco = agora</span></label>
        <label data-rua>Cliente <select name="cliente_id">${UI.opcoes(clientes, null)}</select></label>
        <label>Portador / responsável físico <input name="portador" placeholder="Ex.: Carlos (vendedor)"></label>
        <label class="full" data-rua>Endereço <input name="endereco"></label>
        <label data-rua>Latitude <input name="lat" type="number" step="any" placeholder="automático"></label>
        <label data-rua>Longitude <input name="lng" type="number" step="any" placeholder="automático"></label>
        <div class="aviso info full" data-rua>📡 Deixe latitude/longitude em branco para usar a <strong>torre da operadora</strong> que o chip do terminal contatou por último.</div>
        <div class="aviso info full hidden" data-manut>🔧 Em manutenção o chip <strong>continua vinculado</strong>; só a localização do terminal muda.</div>
        <label class="full">Observação <textarea name="observacao"></textarea></label>
      </div>`,
    textoBotao: "Registrar",
    onSalvar: async (d) => {
      if (d.destino !== "rua") { delete d.lat; delete d.lng; }
      const r = await API.post("/movimentacoes", d);
      UI.toast(r.torre ? `Movimentado · posição pela torre ${r.torre.torre}` : "Movimentação registrada");
      depois && depois();
    },
  });
  const destino = ov.querySelector("[name=destino]");
  const cliente = ov.querySelector("[name=cliente_id]");
  const atualizar = () => {
    ov.querySelectorAll("[data-rua]").forEach((e) => e.classList.toggle("hidden", destino.value !== "rua"));
    ov.querySelector("[data-manut]").classList.toggle("hidden", destino.value !== "manutencao");
  };
  destino.onchange = atualizar;
  cliente.onchange = () => {
    const c = clientes.find((x) => String(x.id) === cliente.value);
    if (c?.endereco) ov.querySelector("[name=endereco]").value = c.endereco;
  };
  atualizar();
};
