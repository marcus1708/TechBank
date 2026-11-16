import { createContext, useContext, useState, type ReactNode } from "react";
import api from "../services/api";

type Usuario = { nome?: string; email: string };
type AuthContextType = { token: string | null; usuarioLogado: Usuario | null; login: (email: string, password: string) => Promise<void>; logout: () => void };
const AuthContext = createContext<AuthContextType | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("token"));
  const [usuarioLogado, setUsuarioLogado] = useState<Usuario | null>(() => { try { const u=localStorage.getItem("usuarioLogado"); return u?JSON.parse(u):null; } catch { return null; } });
  const login = async (email: string, password: string) => {
    const response = await api.post("/users/login", { email, senha: password });
    const received = response.data.token as string;
    if (!received) throw new Error("A API não retornou token de autenticação.");
    const normalized = received.startsWith("Bearer ") ? received : `Bearer ${received}`;
    const user = { nome: response.data.nome || response.data.usuario?.nome, email };
    localStorage.setItem("token", normalized); localStorage.setItem("usuarioLogado", JSON.stringify(user));
    setToken(normalized); setUsuarioLogado(user);
  };
  const logout = () => { localStorage.removeItem("token"); localStorage.removeItem("usuarioLogado"); setToken(null); setUsuarioLogado(null); };
  return <AuthContext.Provider value={{ token, usuarioLogado, login, logout }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value=useContext(AuthContext); if(!value) throw new Error("useAuth deve ser usado dentro de AuthProvider"); return value; }
