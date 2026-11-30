import { Router, Request, Response, NextFunction } from 'express';
import { autenticar } from '../middleware/autenticar';
import { transferirPix, buscarExtratoPix, listarDestinatariosPix } from '../controllers/pix.controller';

const router = Router();

const autorizarPix = (req: Request, res: Response, next: NextFunction): void => {
  const usuarioId = req.method === 'POST' ? req.body?.remetente : req.params.usuarioId;
  if (typeof usuarioId !== 'string' || usuarioId.toLowerCase() !== res.locals.usuarioId) {
    res.status(403).json({ erro: 'Usuário não autorizado' });
    return;
  }
  next();
};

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
 *         destinatario:
 *           type: string
 *           description: ID do usuário destinatário
 *         valor:
 *           type: number
 *           description: Valor da transferência
 *         descricao:
 *           type: string
 *           description: Descrição opcional do Pix
 *         status:
 *           type: string
 *           enum:
 *             - pendente
 *             - concluido
 *             - cancelado
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Data de criação da transferência
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Data da última atualização
 */

/**
 * @swagger
 * /pix:
 *   post:
 *     summary: Realiza uma transferência Pix
 *     tags: [Pix]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/Pix'
 *               - type: object
 *                 properties:
 *                   contaOrigemId:
 *                     type: string
 *                     pattern: '^[a-fA-F0-9]{24}$'
 *                     minLength: 24
 *                     maxLength: 24
 *                     description: ID opcional da conta de origem do usuário autenticado; obrigatório quando ele possui mais de uma conta
 *     responses:
 *       201:
 *         description: Pix realizado com sucesso
 *       400:
 *         description: IDs, descrição ou valor inválidos; usuários iguais ou saldo insuficiente
 *       401:
 *         description: Token ausente ou inválido
 *       403:
 *         description: Remetente diferente do usuário autenticado
 *       404:
 *         description: Conta não encontrada
 *       409:
 *         description: Usuário possui mais de uma conta vinculada
 *       503:
 *         description: Autenticação não configurada
 */
router.post('/', autenticar, autorizarPix, transferirPix);

/**
 * @swagger
 * /pix/destinatarios:
 *   get:
 *     summary: Lista nomes e IDs de destinatários Pix
 *     tags: [Pix]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Usuários, exceto o autenticado, com nome e ID
 *       401:
 *         description: Token ausente ou inválido
 */
router.get('/destinatarios', autenticar, listarDestinatariosPix);

/**
 * @swagger
 * /pix/extrato/{usuarioId}:
 *   get:
 *     summary: Retorna o extrato Pix do usuário
 *     tags: [Pix]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: usuarioId
 *         description: ID do usuário autenticado
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Extrato retornado com sucesso
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [enviados, recebidos]
 *               properties:
 *                 enviados:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Pix'
 *                 recebidos:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Pix'
 *       401:
 *         description: Token ausente ou inválido
 *       403:
 *         description: Usuário diferente do autenticado
 *       500:
 *         description: Erro ao consultar extrato Pix
 *       503:
 *         description: Autenticação não configurada
 */
router.get('/extrato/:usuarioId', autenticar, autorizarPix, buscarExtratoPix);

export default router;
