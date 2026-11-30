import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import { setupSwagger } from './swagger';
import userRoutes from './routes/user.routes';
import contaRoutes from './routes/conta.routes';
import cartaoVirtualRoutes from './routes/cartaoVirtual.routes';
import faturaRoutes from './routes/fatura.routes';
import pixRoutes from './routes/pix.routes';
import poupancaRoutes from './routes/poupanca.routes';
import boletoRoutes from './routes/boleto.routes';
import dotenv from 'dotenv';

dotenv.config({ path: '../backend/.env' });

const PORT = process.env.PORT || 3000;

async function startServer() {
  const app = express();

  // Configuração do CORS
  app.use(cors({
    origin: 'http://localhost:5173',
    credentials: true,
  }));

  app.use(express.json());

  // Rota inicial
  app.get('/', (req, res) => {
    res.send('🚀 API TechBank está no ar!');
  });

  await mongoose.connect(process.env.MONGO_URL as string);

  setupSwagger(app);

  // Rotas
  app.use('/users', userRoutes);
  app.use('/', contaRoutes);

  // Cartão virtual e fatura
  app.use('/cartoes', cartaoVirtualRoutes);
  app.use('/cartoes', faturaRoutes);

  // PIX
  app.use('/pix', pixRoutes);
  app.use('/poupanca', poupancaRoutes);
  app.use('/boletos', boletoRoutes);

  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('❌ Error starting server:', err);
});
