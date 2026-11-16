# TechBank Frontend

Frontend React + TypeScript + Vite do TechBank, com layout administrativo responsivo, inspirado no painel Hospeda+.

## Requisitos
- Node.js e npm
- API TechBank executando em `http://localhost:3000`

## Instalação
```bash
npm install
npm run dev
```
Acesse o endereço informado pelo Vite (normalmente `http://localhost:5173`).

## Configuração da API
Por padrão, as requisições usam `http://localhost:3000`. Para alterar, crie `.env` baseado em `.env.example` e defina `VITE_API_URL`.

## Rotas usadas conforme o frontend original
- `POST /users/login` — autenticação com `{ email, senha }`
- `POST /users` — cadastro de usuário
- `GET /users` — listagem de usuários
- `GET /bill` — listagem de contas
- `POST /bill` — criação de conta
- `GET /bill/:id` — consulta de conta
- `DELETE /bill/:id` — exclusão de conta
- `PATCH /bill/deposito/:id` — depósito
- `PUT /bill/saque/:id` — saque

O token recebido no login é armazenado no localStorage e enviado como `Authorization: Bearer ...` nas requisições seguintes.
