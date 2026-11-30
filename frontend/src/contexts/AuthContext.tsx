import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import api from "../services/api";

type Usuario = {
  id?: string;
  _id?: string;
  nome?: string;
  email: string;
  profissao?: string;
  idade?: number;
};

type AuthContextType = {
  token: string | null;
  usuarioLogado: Usuario | null;
  login: (email: string, password: string, options?: { isCurrent?: () => boolean; onSuccess?: (data: unknown) => void }) => Promise<unknown>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextType | null>(null);
const snapshotKey = "authSnapshot";
const emptyAuth = { token: null, usuarioLogado: null };

type AuthState = { token: string | null; usuarioLogado: Usuario | null };

function storageSnapshot() {
  return [localStorage.getItem("token"), localStorage.getItem("usuarioLogado"), localStorage.getItem(snapshotKey)] as const;
}

function readAuth(): AuthState {
  const [token, usuario, snapshot] = storageSnapshot();
  if (!token || !usuario || !snapshot) return emptyAuth;
  try {
    const committed = JSON.parse(snapshot);
    if (committed.token !== token || committed.usuario !== usuario) return emptyAuth;
    const user = JSON.parse(usuario);
    if (!user || typeof user !== "object" || Array.isArray(user) || !(user.id || user._id)) return emptyAuth;
    return { token, usuarioLogado: user };
  } catch {
    return emptyAuth;
  }
}

export class AuthLoginObsoleteError extends Error {
  constructor() {
    super("Tentativa de login obsoleta.");
    this.name = "AuthLoginObsoleteError";
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(readAuth);
  const authEpoch = useRef(0);
  const active = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    active.current = true;
    const sync = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || (event.key !== null && event.key !== "token" && event.key !== "usuarioLogado" && event.key !== snapshotKey)) return;
      authEpoch.current++;
      if (timer.current !== undefined) clearTimeout(timer.current);
      flushSync(() => setAuth(emptyAuth));
      timer.current = setTimeout(() => { timer.current = undefined; setAuth(readAuth()); }, 0);
    };
    window.addEventListener("storage", sync);
    setAuth(readAuth());
    return () => {
      active.current = false;
      authEpoch.current++;
      if (timer.current !== undefined) clearTimeout(timer.current);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const login = async (email: string, password: string, options?: { isCurrent?: () => boolean; onSuccess?: (data: unknown) => void }) => {
    const epoch = ++authEpoch.current;
    if (timer.current !== undefined) clearTimeout(timer.current);
    const initial = storageSnapshot();
    const isCurrent = () => active.current && epoch === authEpoch.current && options?.isCurrent?.() !== false && storageSnapshot().every((value, index) => value === initial[index]);
    let response;
    try {
      response = await api.post("/users/login", { email, senha: password });
    } catch (error) {
      if (!isCurrent()) throw new AuthLoginObsoleteError();
      throw error;
    }

    if (!isCurrent()) throw new AuthLoginObsoleteError();

    const received = response.data.token as string;

    if (!received) {
      throw new Error("A API não retornou token de autenticação.");
    }

    const normalized = received.startsWith("Bearer ")
      ? received
      : `Bearer ${received}`;

    // O backend retorna os dados do usuário dentro de response.data.usuario.
    const dadosUsuario = response.data.usuario || {};

    const user: Usuario = {
      id: dadosUsuario.id || dadosUsuario._id || response.data.id,
      _id: dadosUsuario._id || dadosUsuario.id || response.data.id,
      nome: dadosUsuario.nome || response.data.nome,
      email: dadosUsuario.email || email,
      profissao: dadosUsuario.profissao,
      idade: dadosUsuario.idade,
    };

    if (!user.id) {
      throw new Error(
        "O login foi realizado, mas a API não retornou o ID do usuário."
      );
    }

    const serializedUser = JSON.stringify(user);
    flushSync(() => setAuth(emptyAuth));
    localStorage.removeItem(snapshotKey);
    localStorage.setItem("token", normalized);
    localStorage.setItem("usuarioLogado", serializedUser);
    localStorage.setItem(snapshotKey, JSON.stringify({ token: normalized, usuario: serializedUser }));

    options?.onSuccess?.(response.data);
    setAuth({ token: normalized, usuarioLogado: user });
    return response.data;
  };

  const logout = () => {
    authEpoch.current++;
    if (timer.current !== undefined) clearTimeout(timer.current);
    flushSync(() => setAuth(emptyAuth));
    localStorage.removeItem(snapshotKey);
    localStorage.removeItem("token");
    localStorage.removeItem("usuarioLogado");
  };

  return (
    <AuthContext.Provider value={{ ...auth, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);

  if (!value) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider");
  }

  return value;
}
