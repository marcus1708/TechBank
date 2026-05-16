=================================================================================================================================================================
# Tech Bank - API e Front
=================================================================================================================================================================

# Banco Digital

Este é um projeto de Banco Digital construído com **React**, **TypeScript**, **TailwindCSS** e **ShadCN/UI**

## Funcionalidades

- Cadastro e login de usuários
- Criação de Conta
- Depósito e Saque na conta
- Design responsivo e moderno

## Tecnologias Utilizadas !

- React + Vite
- TypeScript
- TailwindCSS
- Axios
- React Router DOM
- ShadCN/UI
- Lucide React (ícones)
- Framer Motion (animações)
- Radix UI Tooltip

## Instalação

1. Clone o repositório:
   ```bash
   git clone https://github.com/marcus1708/TechBank.git
   cd TechBank
   ```

2. Instale as dependências:
   ```bash
   npm install
   ```

3. Execute o projeto:
   ```bash
   npm run dev
   ```

## Estrutura de Pastas

```
src/
├── components/
│   ├── ui/
│   │   ├── button.tsx
│   │   └── input.tsx
├── contexts/
│   └── AuthContext.tsx
├── pages/
│   ├── AddProductPage.tsx
│   ├── CartPage.tsx
│   ├── CheckoutPage.tsx
│   ├── LoginPage.tsx
│   ├── ProductsPage.tsx
│   ├── RegisterPage.tsx
│   └── WelcomePage.tsx
├── App.tsx
└── main.tsx
```

## Observações

- O projeto utiliza LocalStorage para armazenar o carrinho.

## 💻 Como rodar o projeto

1. **Clone o repositório:**

```
git clone https://github.com/marcus1708/TechBank.git
```

2. **Execute o Container:**
   
 ```bash
docker-compose up -d
```

3. **Instale as dependências:**

 ```bash
npm install
npm run dev
```

4. **Acesse a API Swagger**

 ```bash
http://localhost:3000/api-docs/
```

Desenvolvido por Marcus Vinicius QA 🚀
