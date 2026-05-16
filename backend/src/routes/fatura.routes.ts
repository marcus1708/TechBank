import { Router } from 'express';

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
router.post('/:id/compras', criarCompraCartao);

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
router.get('/:id/fatura', consultarFatura);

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
 *     responses:
 *       200:
 *         description: Fatura paga com sucesso
 */
router.patch('/:id/pagar-fatura', pagarFatura);

export default router;