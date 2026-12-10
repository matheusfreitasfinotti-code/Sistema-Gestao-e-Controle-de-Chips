// Tela: Auditoria (somente admin) — quem alterou o quê
window.TELAS = window.TELAS || {};

TELAS.auditoria = async function (el) {
  const logs = await API.get("/auditoria");
  const resumo = (json) => {
    if (!json) return "";
    try {
      const o = JSON.parse(json);
      return Object.entries(o).filter(([, v]) => v !== null && v !== "")
        .map(([k, v]) => `<span class="muted">${UI.esc(k)}:</span> ${UI.esc(typeof v === "object" ? JSON.stringify(v) : v)}`).join("<br>");
    } catch { return UI.esc(json); }
  };

  el.innerHTML = `
    <div class="page-head"><div><h1>Auditoria</h1><p>Registro de todas as alterações feitas no sistema</p></div></div>
    <div class="card"><div class="tabela-wrap"><table>
      <thead><tr><th>Data</th><th>Usuário</th><th>Ação</th><th>Registro</th><th>Antes</th><th>Depois</th></tr></thead>
      <tbody>${logs.map((l) => `
        <tr>
          <td style="white-space:nowrap">${UI.data(l.data_hora)}</td>
          <td>${UI.esc(l.usuario_nome || "—")}</td>
          <td><span class="badge">${UI.esc(l.acao)}</span></td>
          <td class="mono">${UI.esc(l.tabela)} #${l.registro_id ?? ""}</td>
          <td style="font-size:12px;max-width:260px">${resumo(l.dados_antes)}</td>
          <td style="font-size:12px;max-width:260px">${resumo(l.dados_depois)}</td>
        </tr>`).join("") || '<tr><td colspan="6" class="vazio">Sem registros</td></tr>'}</tbody>
    </table></div></div>`;
};
