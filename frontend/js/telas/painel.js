// Tela: Painel (dashboard)
window.TELAS = window.TELAS || {};

TELAS.painel = async function (el) {
  const d = await API.get("/dashboard");
  const loc = d.terminais_por_localizacao;
  const maxMes = Math.max(1, ...d.evolucao.map((e) => e.total_mb));

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Painel</h1><p>Visão geral dos terminais e chips · referência de consumo: <strong>${UI.mes(d.competencia)}</strong></p></div>
    </div>

    <div class="grid-kpi">
      ${kpi("Terminais", d.total_terminais, `${d.terminais_sem_chip} ativo(s) sem chip`)}
      ${kpi("Na rua", loc.rua || 0, "com clientes/vendedores")}
      ${kpi("Em estoque", loc.estoque || 0, "disponíveis")}
      ${kpi("Em manutenção", loc.manutencao || 0, "chip continua vinculado")}
      ${kpi("Chips", d.total_chips, `${d.chips_por_status.ativo || 0} ativos`)}
      ${kpi("Chips sem terminal", d.chips_sem_terminal.length, "em estoque ou livres")}
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h2>Alertas</h2><span class="badge ${d.alertas.length ? "b-manutencao" : "b-ativo"}">${d.alertas.length}</span></div>
        ${d.alertas.length ? d.alertas.map((a) => `
          <div class="alerta-item">
            <div class="alerta-ico ${a.nivel}">${a.tipo === "franquia" ? UI.icone.alerta : UI.icone.offline}</div>
            <div style="flex:1">
              <div><strong>${a.tipo === "franquia" ? "Franquia acima de 80%" : "Chip sem consumo"}</strong></div>
              <div class="muted">${UI.esc(a.mensagem)}</div>
              <div style="margin-top:4px">${UI.iccid(a.iccid)} ${a.numero_serie ? `· terminal <span class="mono">${UI.esc(a.numero_serie)}</span>` : ""}</div>
            </div>
            <button class="btn sec peq" data-chip="${a.chip_id}">Ver chip</button>
          </div>`).join("") : '<div class="vazio">Nenhum alerta no momento 🎉</div>'}
      </div>

      <div class="card">
        <div class="card-head"><h2>Consumo total por mês</h2><span class="muted">MB</span></div>
        <div class="card-pad">
          <div class="barras-mes">
            ${d.evolucao.map((e) => `
              <div class="col">
                <span class="v">${e.total_mb.toLocaleString("pt-BR")}</span>
                <div class="b" style="height:${(e.total_mb / maxMes) * 100}%"></div>
                <span class="lab">${UI.mes(e.competencia)}</span>
              </div>`).join("")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Top consumo · ${UI.mes(d.competencia)}</h2></div>
        <div class="tabela-wrap"><table>
          <thead><tr><th>ICCID</th><th>Terminal</th><th class="num">Uso</th><th>Franquia</th></tr></thead>
          <tbody>${d.top_consumo.map((t) => `
            <tr><td>${UI.iccid(t.iccid)}</td><td class="mono">${UI.esc(t.numero_serie || "—")}</td>
            <td class="num">${UI.mb(t.mb_usado)}</td>
            <td>${UI.barra(t.franquia_mb ? Math.round((t.mb_usado / t.franquia_mb) * 1000) / 10 : null)}</td></tr>`).join("")}
          </tbody></table></div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Chips sem terminal</h2></div>
        ${d.chips_sem_terminal.length ? `<table><tbody>${d.chips_sem_terminal.map((c) => `
          <tr><td>${UI.iccid(c.iccid)}</td><td>${UI.badge(c.status)}</td>
          <td class="num"><button class="btn sec peq" data-vincular="${c.id}">Vincular</button></td></tr>`).join("")}
          </tbody></table>` : '<div class="vazio">Todos os chips estão em uso</div>'}
      </div>
    </div>`;

  el.querySelectorAll("[data-chip]").forEach((b) => (b.onclick = () => TELAS.abrirChip(+b.dataset.chip)));
  el.querySelectorAll("[data-vincular]").forEach((b) => (b.onclick = () =>
    TELAS.modalVincular({ chipId: +b.dataset.vincular, depois: () => TELAS.painel(el) })));
};

function kpi(rotulo, valor, sub) {
  return `<div class="card kpi"><div class="rot">${rotulo}</div><div class="val">${valor}</div><div class="sub">${sub}</div></div>`;
}
