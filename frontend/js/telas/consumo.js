// Tela: Consumo de dados (importação CSV/XLSX + acompanhamento mensal)
window.TELAS = window.TELAS || {};

TELAS.consumo = async function (el, competencia) {
  const [dados, comps, imps] = await Promise.all([
    API.get("/consumo" + (competencia ? `?competencia=${competencia}` : "")),
    API.get("/consumo/competencias"),
    API.get("/importacoes"),
  ]);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Consumo de dados</h1><p>Uso mensal por chip, % da franquia e alertas (≥ 80% ou sem consumo)</p></div>
      <label style="max-width:180px">Mês de referência
        <select id="comp">${comps.map((c) => `<option value="${c}" ${c === dados.competencia ? "selected" : ""}>${UI.mes(c)}</option>`).join("")}</select>
      </label>
    </div>

    <div class="grid-2" style="grid-template-columns:2fr 1fr">
      <div class="card">
        <div class="card-head"><h2>Chips · ${UI.mes(dados.competencia)}</h2></div>
        <div class="tabela-wrap"><table>
          <thead><tr><th>ICCID</th><th>Terminal</th><th class="num">Usado</th><th class="num">Franquia</th><th>% da franquia</th><th>Alerta</th></tr></thead>
          <tbody>${dados.itens.map((i) => `
            <tr>
              <td><button class="btn-link" data-chip="${i.chip_id}">${UI.iccid(i.iccid)}</button></td>
              <td class="mono">${UI.esc(i.numero_serie || "—")}</td>
              <td class="num">${UI.mb(i.mb_usado)}</td>
              <td class="num">${UI.mb(i.franquia_mb)}</td>
              <td>${UI.barra(i.percentual)}</td>
              <td>${i.alerta === "franquia" ? '<span class="badge b-manutencao">Franquia</span>'
                : i.alerta === "sem_consumo" ? '<span class="badge b-cancelado">Sem consumo</span>' : ""}</td>
            </tr>`).join("")}</tbody>
        </table></div>
      </div>

      <div style="display:grid;gap:18px;align-content:start">
        <div class="card card-pad">
          <h2>Importar arquivo da operadora</h2>
          <p class="muted" style="margin:6px 0 14px">CSV ou Excel exportado do portal. Colunas: <span class="mono">ICCID</span>, <span class="mono">Competencia</span>, <span class="mono">Consumo_MB</span>.</p>
          <form id="form-imp" style="display:grid;gap:10px">
            <input type="file" name="arquivo" accept=".csv,.txt,.xlsx" required>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn" type="submit">Importar</button>
              <button class="btn sec" type="button" id="modelo">Baixar modelo CSV</button>
            </div>
          </form>
          <div id="res-imp" style="margin-top:12px"></div>
          <p class="ajuda" style="margin:12px 0 0">Integração via API da operadora: preparada no backend (<span class="mono">FonteAPIOperadora</span>).</p>
        </div>
        <div class="card">
          <div class="card-head"><h2>Últimas importações</h2></div>
          ${imps.map((i) => `<div class="alerta-item" style="display:block">
              <div><strong>${UI.esc(i.arquivo)}</strong> <span class="muted">· ${i.origem}</span></div>
              <div class="muted" style="font-size:12.5px">${UI.data(i.data_hora)} · ${UI.esc(i.usuario_nome || "")} · ${i.linhas_ok} ok, ${i.linhas_erro} erro(s)</div>
            </div>`).join("")}
        </div>
      </div>
    </div>`;

  el.querySelector("#comp").onchange = (e) => TELAS.consumo(el, e.target.value);
  el.querySelectorAll("[data-chip]").forEach((b) => (b.onclick = () => TELAS.abrirChip(+b.dataset.chip)));

  el.querySelector("#modelo").onclick = () => {
    const agora = new Date();
    const mes = `${String(agora.getMonth() + 1).padStart(2, "0")}/${agora.getFullYear()}`;
    const csv = "ICCID;Competencia;Consumo_MB\n" + dados.itens.map((i) => `${i.iccid};${mes};0`).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
    a.download = "modelo_consumo.csv";
    a.click();
  };

  el.querySelector("#form-imp").addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = el.querySelector("#res-imp");
    try {
      const r = await API.post("/consumo/importar", new FormData(e.target));
      res.innerHTML = `<div class="aviso ${r.linhas_erro ? "erro" : "ok"}">
        ${r.linhas_ok} linha(s) importada(s), ${r.linhas_erro} com erro.
        ${r.erros.length ? `<ul style="margin:6px 0 0;padding-left:18px">${r.erros.map((x) => `<li>${UI.esc(x)}</li>`).join("")}</ul>` : ""}
      </div>`;
      UI.toast("Importação concluída");
      setTimeout(() => TELAS.consumo(el), r.linhas_erro ? 3500 : 800);
    } catch (err) {
      res.innerHTML = `<div class="aviso erro">${UI.esc(err.message)}</div>`;
    }
  });
};
