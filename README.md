# TechBank

O TechBank é uma aplicação de banco digital para simulação, com frontend em React e API em Node.js, TypeScript e MongoDB. As movimentações alteram os dados persistidos pela aplicação; não são operações bancárias reais.

## Funcionalidades

- Cadastro e autenticação de usuários com JWT.
- Criação e consulta de contas, depósitos e saques.
- Pix simulado entre contas, seleção de destinatários e extrato.
- Cartões virtuais: criação, bloqueio, desbloqueio, limite, compras e fatura.
- Tech Cofrinho: guardar e resgatar valores, com histórico, sem rendimento.
- Pagamento simulado de boleto: validação, seleção de conta, débito e histórico.
- Rotas protegidas e consulta de recursos vinculados ao usuário autenticado. A interface exibe mensagens de retorno em pop-ups.

### Boleto simulado

O pagamento aceita **código de barras bancário de 44 dígitos**, não linha digitável de 47 dígitos. O valor é extraído do código e o nome apresentado é determinístico: `Empresa fictícia - banco NNN`.

> Simulação: este pagamento não quita um boleto real. A validação verifica apenas o formato e o dígito verificador do código. Não verifica a existência do boleto, o banco ou o beneficiário. A empresa é fictícia e não identifica o beneficiário real.

O débito e o histórico são persistidos no TechBank. Se a operação retornar resultado incerto, confira o saldo e o histórico antes de tentar novamente. A confirmação de pagamento na interface possui testes pendentes de correção; não considere o fluxo validado para uso confiável.

> Gerador de Boleto: https://geradorbrasil.com/gerador-de-boleto 

## Tecnologias

- Frontend: React, TypeScript, Vite, React Router e Axios.
- Backend: Node.js, Express, TypeScript, Mongoose e JWT.
- Banco de dados: MongoDB.
- Documentação da API: Swagger UI.

## Executar localmente

### Pré-requisitos

- Node.js e npm.
- MongoDB acessível. Para operações que usam transações, como boleto e Cofrinho, é necessário um MongoDB configurado como **replica set**.
- Docker e Docker Compose são opcionais.

### Backend

Na pasta `backend`, instale as dependências usando o arquivo de lock existente e configure as variáveis de ambiente antes de iniciar:

```powershell
cd backend
npm ci
npm run dev
```

A API lê `MONGO_URL`, `JWT_SECRET` e, opcionalmente, `PORT` do ambiente ou de `backend/.env`. Use um segredo JWT próprio, com pelo menos 32 caracteres, e mantenha credenciais fora do Git. A porta padrão é `3000`.

Com a API em execução, acesse a documentação em `http://localhost:3000/api-docs/`, ajustando a porta se necessário.

**Docker Compose:** o arquivo está em `backend/docker-compose.yml` e configura a API na porta `3001` e um MongoDB standalone. Nessa configuração, o MongoDB não suporta as transações necessárias para boleto e Cofrinho. Além disso, o segredo JWT de exemplo do Compose não atende ao mínimo exigido pela autenticação: substitua-o por um segredo seguro antes de usar. O frontend usa a porta `3000` por padrão; ajuste `VITE_API_URL` se a API estiver na `3001`.

### Frontend

Em outro terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Acesse o endereço informado pelo Vite, normalmente `http://localhost:5173`. A API padrão é `http://localhost:3000`; para usar outro endereço, configure `VITE_API_URL` em `frontend/.env` a partir de `frontend/.env.example`. O CORS da API está configurado para `http://localhost:5173`.

## API

Após o login em `POST /users/login`, envie o token nas rotas protegidas como `Authorization: Bearer <token>`. O Swagger apresenta os parâmetros, retornos e erros disponíveis. Principais grupos:

| Grupo | Rotas | Descrição |
| --- | --- | --- |
| Usuários | `/users` | Cadastro, login e perfil. |
| Contas | `/bill` | Criação, consulta, depósito, saque e exclusão. |
| Pix | `/pix` | Transferência simulada, destinatários e extrato. |
| Cartões e faturas | `/cartoes` | Cartões virtuais, compras e pagamento de fatura. |
| Cofrinho | `/poupanca` | Consulta, guardar e resgatar. |
| Boletos | `/boletos/validar`, `/boletos/pagar`, `/boletos` | Validar código, registrar pagamento simulado e consultar histórico. |

As rotas protegidas usam o usuário do token para restringir o acesso aos recursos. Em caso de falha no Pix, confira os saldos antes de repetir: os fluxos existentes não garantem atomicidade em todos os cenários.

## Testes

Os testes automatizados usam mocks para os fluxos cobertos e não comprovam a atomicidade contra um MongoDB real.

```powershell
# Na pasta backend
npm test

# Na pasta frontend
node --test tests/*.test.cjs
```

O backend pode ser compilado com `npm run build` na pasta `backend`. O build do frontend usa `npm run build` na pasta `frontend`. A verificação TypeScript isolada do frontend apresenta erros de declarações e configuração no estado atual.

## Estrutura

```text
TechBank/
├── backend/
│   ├── src/          # API, rotas, controllers e modelos
│   ├── tests/        # Testes da API
│   └── docker-compose.yml
└── frontend/
    ├── src/          # Interface, autenticação e serviços
    └── tests/        # Testes da interface
```
