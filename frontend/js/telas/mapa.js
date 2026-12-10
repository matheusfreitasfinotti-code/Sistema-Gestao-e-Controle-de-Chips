// Tela: Mapa dos terminais na rua (Leaflet + OpenStreetMap)
window.TELAS = window.TELAS || {};

TELAS.mapa = async function (el) {
  const itens = await API.get("/mapa");
  const comPos = itens.filter((i) => i.lat != null);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>Mapa</h1><p>${itens.length} terminal(is) na rua · posição pela última torre (ERB) que o chip contatou</p></div>
      <button class="btn sec" id="atualizar">📡 Atualizar posições pela operadora</button>
    </div>
    <div class="card" style="padding:8px"><div id="mapa"></div></div>
    <div class="mapa-legenda">
      <span>● Ponto = torre da operadora</span><span>◯ Círculo = raio aproximado da célula</span>
      ${itens.length - comPos.length ? `<span>${itens.length - comPos.length} sem coordenadas</span>` : ""}
    </div>`;

  if (typeof L === "undefined") {
    el.querySelector("#mapa").innerHTML = '<div class="vazio">Sem internet para carregar o mapa (Leaflet/OpenStreetMap).</div>';
    return;
  }

  const mapa = L.map("mapa").setView([-20.30, -40.30], 12);
  APP.mapaLeaflet = mapa;
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: "&copy; OpenStreetMap",
  }).addTo(mapa);

  const icone = L.divIcon({
    className: "",
    html: '<div style="width:16px;height:16px;border-radius:50%;background:#0f6e64;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',
    iconSize: [16, 16], iconAnchor: [8, 8],
  });

  comPos.forEach((i) => {
    if (i.precisao_m) L.circle([i.lat, i.lng], { radius: i.precisao_m, color: "#0f6e64", weight: 1, fillOpacity: 0.08 }).addTo(mapa);
    L.marker([i.lat, i.lng], { icon: icone }).addTo(mapa).bindPopup(`
      <strong style="font-family:monospace">${UI.esc(i.numero_serie)}</strong><br>
      ${UI.esc(i.fabricante ? `${i.fabricante} ${i.modelo}` : "")}<br>
      Cliente: ${UI.esc(i.cliente_nome || "—")}<br>
      Portador: ${UI.esc(i.portador || "—")}<br>
      Chip: <span style="font-family:monospace">${UI.esc(i.iccid || "sem chip")}</span><br>
      ${i.fonte === "torre" ? `Torre: ${UI.esc(i.torre)} (±${i.precisao_m} m)<br>Leitura: ${UI.data(i.torre_data)}` : "Posição informada na movimentação"}<br>
      <a href="#" data-abrir="${i.id}">Ver terminal</a>`);
  });
  mapa.on("popupopen", (e) => {
    e.popup.getElement().querySelector("[data-abrir]").onclick = (ev) => {
      ev.preventDefault();
      TELAS.abrirTerminal(+ev.target.dataset.abrir);
    };
  });
  if (comPos.length) mapa.fitBounds(comPos.map((i) => [i.lat, i.lng]), { padding: [60, 60], maxZoom: 14 });

  el.querySelector("#atualizar").onclick = async () => {
    const chips = itens.filter((i) => i.chip_id);
    for (const i of chips) {
      try { await API.post(`/chips/${i.chip_id}/localizar`); } catch (e) { UI.toast(e.message, "erro"); }
    }
    UI.toast(`${chips.length} posição(ões) atualizada(s)`);
    TELAS.mapa(el);
  };
};
