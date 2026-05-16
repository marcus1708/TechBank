import express from 'express';
import cors from 'cors';

import userRoutes from './routes/user.routes';
import faturaRoutes from './routes/fatura.routes';

const app = express();

// Configuração do CORS
app.use(cors({
  origin: "http://localhost:5173",
  credentials: true,
}));

// Middleware JSON
app.use(express.json());

// Rotas
app.use('/users', userRoutes);

app.use('/cartoes', faturaRoutes);

// Porta
const PORT = process.env.PORT || 3000;

// Inicialização do servidor
app.listen(PORT, () => {

  console.log(
    `Server is running on http://localhost:${PORT}`
  );

});

export default app;