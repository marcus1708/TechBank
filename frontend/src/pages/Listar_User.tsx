
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";

interface Usuario {
  id: number;
  nome: string;
  email: string;
  profissao: string;
  idade: number;
}

export default function UserListPage() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [busca, setBusca] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const fetchUsuarios = async () => {
      try {
        const response = await axios.get("http://localhost:3000/users");
        setUsuarios(response.data);
      } catch (err) {
        setError("Erro ao carregar usuários. Tente novamente.");
      }
    };

    fetchUsuarios();
  }, []);

  const usuariosFiltrados = useMemo(() => {
    return usuarios.filter((usuario) => {
      const termo = busca.toLowerCase();

      return (
        usuario.nome.toLowerCase().includes(termo) ||
        usuario.email.toLowerCase().includes(termo)
      );
    });
  }, [usuarios, busca]);

  return (
    <div className="min-h-screen bg-[#f3f4f6] flex flex-col">

      {/* Cabeçalho superior */}
      <header className="h-[88px] bg-white border-b border-gray-200 flex items-center justify-between px-8 md:px-12">
        <div className="text-sm">
          <span className="text-gray-400">TECHBANK</span>
          <span className="text-gray-400 mx-1">/</span>
          <span className="font-semibold text-gray-900">Usuários</span>
        </div>

        <div className="flex items-center gap-2 text-sm text-gray-500">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          Ambiente seguro
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 md:px-10 py-12">

        {/* Título e botão */}
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-6 mb-9">

          <div>
            <p className="text-xs font-bold tracking-[0.15em] text-blue-400 mb-4">
              CADASTROS
            </p>

            <h1 className="text-4xl font-light tracking-tight text-slate-900">
              Usuários
            </h1>

            <p className="text-gray-500 mt-3 text-sm">
              Consulte e gerencie os usuários cadastrados no TechBank.
            </p>
          </div>

          {/* Botão Criar Usuário */}
          <button
            onClick={() => navigate("/register")}
            className="bg-[#173f5c] hover:bg-[#102f46] text-white px-6 py-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-3 transition shadow-sm"
          >
            <span className="text-xl font-light">+</span>
            Criar usuário
          </button>

        </div>

        {/* Card da listagem */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">

          {/* Busca e quantidade */}
          <div className="p-6 flex flex-col sm:flex-row justify-between items-center gap-4 border-b border-slate-100">

            <div className="relative w-full sm:max-w-md">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-lg">
                ⌕
              </span>

              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome ou email..."
                className="w-full border border-slate-200 rounded-xl py-3 pl-11 pr-4 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 transition"
              />
            </div>

            <span className="text-sm text-gray-500 whitespace-nowrap">
              {usuariosFiltrados.length} usuário(s)
            </span>

          </div>

          {error ? (
            <div className="p-10 text-center text-red-500 text-sm">
              {error}
            </div>
          ) : usuariosFiltrados.length > 0 ? (

            /* Tabela de usuários */
            <div className="overflow-x-auto">
              <table className="w-full text-left">

                <thead className="bg-slate-50 border-b border-slate-100">
                  <tr>
                    <th className="px-6 py-4 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                      Usuário
                    </th>

                    <th className="px-6 py-4 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                      Profissão
                    </th>

                    <th className="px-6 py-4 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                      Idade
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {usuariosFiltrados.map((usuario) => (
                    <tr
                      key={usuario.id}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50 transition"
                    >
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-full bg-blue-100 text-[#173f5c] flex items-center justify-center font-semibold">
                            {usuario.nome.charAt(0).toUpperCase()}
                          </div>

                          <div>
                            <p className="font-semibold text-sm text-slate-800">
                              {usuario.nome}
                            </p>

                            <p className="text-xs text-gray-400 mt-1">
                              {usuario.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {usuario.profissao}
                      </td>

                      <td className="px-6 py-5 text-sm text-slate-600">
                        {usuario.idade}
                      </td>
                    </tr>
                  ))}
                </tbody>

              </table>
            </div>

          ) : (

            /* Estado vazio */
            <div className="min-h-[220px] flex flex-col items-center justify-center text-center p-8">
              <span className="text-4xl text-slate-400 mb-4">⌕</span>

              <p className="text-gray-500 text-sm">
                {busca
                  ? "Nenhum usuário encontrado para essa busca."
                  : "Nenhum usuário cadastrado."}
              </p>
            </div>

          )}

        </div>

      </main>

      {/* Rodapé */}
      <footer className="py-6 text-center text-[11px] tracking-wide text-slate-400">
        TECHBANK · Sua vida financeira em um só lugar
      </footer>

    </div>
  );
}
