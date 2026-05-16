import { Router } from 'express';

import { transferirPix, buscarExtratoPix } from '../controllers/pix.controller';

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Pix
 *   description: Transferências e extrato Pix
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     Pix:
 *       type: object
 *       required:
 *         - remetente
 *         - destinatario
 *         - valor
 *       properties:
 *         remetente:
 *           type: string
 *           description: ID do usuário remetente
 *
 *         destinatario:
 *           type: string
 *           description: ID do usuário destinatário
 *
 *         valor:
 *           type: number
 *           description: Valor da transferência
 *
 *         descricao:
 *           type: string
 *           description: Descrição opcional do Pix
 *
 *         status:
 *           type: string
 *           enum:
 *             - pendente
 *             - concluido
 *             - cancelado
 */

/**
 * @swagger
 * /pix:
 *   post:
 *     summary: Realiza uma transferência Pix
 *     tags: [Pix]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Pix'
 *
 *     responses:
 *       201:
 *         description: Pix realizado com sucesso
 *
 *       400:
 *         description: Saldo insuficiente ou valor inválido
 *
 *       404:
 *         description: Conta não encontrada
 */
router.post('/', transferirPix);

/**
 * @swagger
 * /pix/extrato/{usuarioId}:
 *   get:
 *     summary: Retorna o extrato Pix do usuário
 *     tags: [Pix]
 *
 *     parameters:
 *       - in: path
 *         name: usuarioId
 *         required: true
 *         schema:
 *           type: string
 *
 *     responses:
 *       200:
 *         description: Extrato retornado com sucesso
 *
 *       404:
 *         description: Usuário não encontrado
 */
router.get('/extrato/:usuarioId', buscarExtratoPix);

export default router;