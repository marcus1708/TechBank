import axios from "axios";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "http://localhost:3000" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  const usuario = localStorage.getItem("usuarioLogado");
  const snapshot = localStorage.getItem("authSnapshot");
  if (snapshot) {
    try {
      const committed = JSON.parse(snapshot);
      if (token && usuario && committed.token === token && committed.usuario === usuario) {
        config.headers.Authorization = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
      }
    } catch {
      // An incomplete session must not authenticate a request.
    }
  }
  return config;
});
export default api;
