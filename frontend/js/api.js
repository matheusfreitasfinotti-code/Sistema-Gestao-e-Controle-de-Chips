// Comunicação com o backend Python (Flask)
const API = {
  async req(metodo, url, corpo) {
    const opts = { method: metodo, headers: {} };
    if (corpo instanceof FormData) {
      opts.body = corpo;
    } else if (corpo !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(corpo);
    }
    const r = await fetch("/api" + url, opts);
    if (r.status === 401) {
      window.location.href = "/";
      throw new Error("Sessão expirada");
    }
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(json.erro || `Erro ${r.status}`);
    return json;
  },
  get: (url) => API.req("GET", url),
  post: (url, corpo) => API.req("POST", url, corpo ?? {}),
  put: (url, corpo) => API.req("PUT", url, corpo),
  del: (url) => API.req("DELETE", url),
};
