import { Router } from 'express';
import { autenticar } from '../middleware/autenticar';

import {
  criarCompraCartao,
  consultarFatura,
  pagarFatura
} from '../controllers/fatura.controller';

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Fatura
 *   description: Gerenciamento da fatura do cartão
 */

/**
 * @swagger
 * /cartoes/{id}/compras:
 *   post:
 *     summary: Realiza uma compra no cartão
 *     tags: [Fatura]
 *
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - descricao
 *               - valor
 *             properties:
 *               descricao:
 *                 type: string
 *
 *               valor:
 *                 type: number
 *
 *     responses:
 *       201:
 *         description: Compra realizada com sucesso
 */
router.post('/:id/compras', autenticar, criarCompraCartao);

/**
 * @swagger
 * /cartoes/{id}/fatura:
 *   get:
 *     summary: Consulta a fatura do cartão
 *     tags: [Fatura]
 *
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *
 *     responses:
 *       200:
 *         description: Fatura retornada com sucesso
 */
router.get('/:id/fatura', autenticar, consultarFatura);

/**
 * @swagger
 * /cartoes/{id}/pagar-fatura:
 *   patch:
 *     summary: Realiza o pagamento da fatura
 *     tags: [Fatura]
 *
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [contaId]
 *             properties:
 *               contaId:
 *                 type: string
 *                 description: Conta do usuário autenticado a ser debitada
 *     responses:
 *       200:
 *         description: Fatura paga com sucesso
 *       400:
 *         description: Conta inválida, fatura sem compras ou saldo insuficiente
 *       404:
 *         description: Conta ou cartão não encontrado
 */
router.patch('/:id/pagar-fatura', autenticar, pagarFatura);

export default router;