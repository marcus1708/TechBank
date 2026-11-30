import { Router } from 'express';
import { autenticar } from '../middleware/autenticar';
import { consultarPoupanca, guardar, resgatar } from '../controllers/poupanca.controller';

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Poupança
 *   description: Cofrinho simulado, sem rendimento, para o usuário autenticado
 * components:
 *   schemas:
 *     PoupancaMovimentacao:
 *       type: object
 *       required: [_id, tipo, valor, conta, createdAt]
 *       properties:
 *         _id:
 *           type: string
 *           example: 507f1f77bcf86cd799439011
 *         tipo:
 *           type: string
 *           enum: [guardar, resgatar]
 *         valor:
 *           type: number
 *           example: 25.50
 *         conta:
 *           type: string
 *           description: ID da conta usada na movimentação
 *           example: 507f1f77bcf86cd799439012
 *         createdAt:
 *           type: string
 *           format: date-time
 *     PoupancaConsulta:
 *       type: object
 *       required: [saldo, movimentacoes]
 *       properties:
 *         saldo:
 *           type: number
 *           example: 125.50
 *         movimentacoes:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PoupancaMovimentacao'
 *     PoupancaOperacao:
 *       type: object
 *       required: [contaId, valor]
 *       properties:
 *         contaId:
 *           type: string
 *           pattern: '^[a-fA-F0-9]{24}$'
 *           minLength: 24
 *           maxLength: 24
 *           description: ID de uma conta pertencente ao usuário autenticado
 *           example: 507f1f77bcf86cd799439012
 *         valor:
 *           type: number
 *           minimum: 0.01
 *           maximum: 10000000000
 *           multipleOf: 0.01
 *           description: Valor em reais, positivo e com no máximo duas casas decimais
 *           example: 25.50
 *     PoupancaMensagem:
 *       type: object
 *       required: [mensagem]
 *       properties:
 *         mensagem:
 *           type: string
 *     PoupancaErro:
 *       type: object
 *       required: [erro]
 *       properties:
 *         erro:
 *           type: string
 */

router.use(autenticar);

/**
 * @swagger
 * /poupanca:
 *   get:
 *     summary: Consulta o saldo e o histórico do cofrinho
 *     description: Retorna apenas os dados do usuário autenticado. Se ainda não houver cofrinho, retorna saldo zero e histórico vazio.
 *     tags: [Poupança]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Saldo e movimentações do cofrinho
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaConsulta'
 *             example:
 *               saldo: 0
 *               movimentacoes: []
 *       401:
 *         description: Token ausente ou inválido
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       500:
 *         description: Não foi possível consultar o cofrinho
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       503:
 *         description: Autenticação não configurada
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 */
router.get('/', consultarPoupanca);

/**
 * @swagger
 * /poupanca/guardar:
 *   post:
 *     summary: Guarda dinheiro da conta no cofrinho
 *     description: Debita uma conta do próprio usuário e credita o cofrinho. O primeiro depósito cria o cofrinho. Exige MongoDB com suporte a transações.
 *     tags: [Poupança]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PoupancaOperacao'
 *     responses:
 *       200:
 *         description: Valor guardado com sucesso
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaMensagem'
 *             example:
 *               mensagem: Valor guardado com sucesso
 *       400:
 *         description: Conta ou valor inválido, saldo inválido ou insuficiente, ou limite de saldo excedido
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       401:
 *         description: Token ausente ou inválido
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       404:
 *         description: Conta não encontrada para o usuário autenticado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       500:
 *         description: Movimentação não confirmada; consulte os saldos antes de tentar novamente
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       503:
 *         description: Autenticação não configurada
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 */
router.post('/guardar', guardar);

/**
 * @swagger
 * /poupanca/resgatar:
 *   post:
 *     summary: Resgata dinheiro do cofrinho para uma conta
 *     description: Debita o cofrinho e credita uma conta do próprio usuário. Exige MongoDB com suporte a transações.
 *     tags: [Poupança]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PoupancaOperacao'
 *     responses:
 *       200:
 *         description: Valor resgatado com sucesso
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaMensagem'
 *             example:
 *               mensagem: Valor resgatado com sucesso
 *       400:
 *         description: Conta ou valor inválido, saldo inválido ou insuficiente, ou limite de saldo excedido
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       401:
 *         description: Token ausente ou inválido
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       404:
 *         description: Conta não encontrada para o usuário autenticado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       500:
 *         description: Movimentação não confirmada; consulte os saldos antes de tentar novamente
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 *       503:
 *         description: Autenticação não configurada
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PoupancaErro'
 */
router.post('/resgatar', resgatar);

export default router;
