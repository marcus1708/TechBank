import express from 'express';
import { autenticar } from '../middleware/autenticar';
import {
  criarConta,
  buscarContaPorId,
  buscarTodasContas,
  atualizarSaldoSaque,
  atualizarSaldoDeposito,
  excluirConta,
  consultarSaldo
} from '../controllers/conta.controller';

const router = express.Router();

/**
 * @swagger
 * /bill:
 *   post:
 *     summary: Cria uma nova conta
 *     tags: [Conta]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               titular:
 *                 type: string
 *                 description: Nome escolhido para o titular da conta
 *               saldo:
 *                 type: number
 *                 description: Saldo inicial da conta
 *     responses:
 *       201:
 *         description: Conta criada com sucesso
 *       400:
 *         description: Usuário autenticado não encontrado
 *       500:
 *         description: Erro ao criar conta
 */
router.post('/bill', autenticar, criarConta);

/**
 * @swagger
 * /bill/{id}:
 *   get:
 *     summary: Busca uma conta pelo ID
 *     tags: [Conta]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID da conta
 *     responses:
 *       200:
 *         description: Conta encontrada
 *       404:
 *         description: Conta não encontrada
 */
router.get('/bill/:id', autenticar, buscarContaPorId);

/**
 * @swagger
 * /bill:
 *   get:
 *     summary: Lista as contas do usuário autenticado
 *     tags: [Conta]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de contas
 *       500:
 *         description: Erro ao buscar contas
 */
router.get('/bill', autenticar, buscarTodasContas);

/**
 * @swagger
 * /bill/saque/{id}:
 *   put:
 *     summary: Realiza um saque em uma conta
 *     tags: [Conta]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID da conta
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               valor:
 *                 type: number
 *                 description: Valor do saque
 *     responses:
 *       200:
 *         description: Saque realizado com sucesso
 *       400:
 *         description: Saldo insuficiente
 *       404:
 *         description: Conta não encontrada
 */
router.put('/bill/saque/:id', autenticar, atualizarSaldoSaque);

/**
 * @swagger
 * /bill/deposito/{id}:
 *   patch:
 *     summary: Realiza um depósito em uma conta
 *     tags: [Conta]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID da conta
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               valor:
 *                 type: number
 *                 description: Valor do depósito
 *     responses:
 *       200:
 *         description: Depósito realizado com sucesso
 *       404:
 *         description: Conta não encontrada
 */
router.patch('/bill/deposito/:id', autenticar, atualizarSaldoDeposito);

/**
 * @swagger
 * /bill/{id}:
 *   delete:
 *     summary: Exclui uma conta pelo ID
 *     tags: [Conta]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID da conta
 *     responses:
 *       200:
 *         description: Conta excluída com sucesso
 *       404:
 *         description: Conta não encontrada
 */
router.delete('/bill/:id', autenticar, excluirConta);
/**
 * @swagger
 * /{id}/saldo:
 *   get:
 *     summary: Consulta o saldo da conta
 *     tags: [Conta]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID da conta bancária
 *
 *     responses:
 *       200:
 *         description: Saldo retornado com sucesso
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 saldo:
 *                   type: number
 *
 *       404:
 *         description: Conta não encontrada
 *
 *       500:
 *         description: Erro interno do servidor
 */
router.get('/:id/saldo', autenticar, consultarSaldo);
export default router;