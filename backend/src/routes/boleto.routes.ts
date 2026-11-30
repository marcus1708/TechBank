import { Router } from 'express';
import { autenticar } from '../middleware/autenticar';
import { listarBoletos, pagarBoleto, validarBoleto } from '../controllers/boleto.controller';

const router = Router();

/**
 * @swagger
 * tags:
 *   - name: Boletos
 *     description: Validação e pagamento simulados de boleto bancário
 * components:
 *   schemas:
 *     BoletoCodigo:
 *       type: object
 *       required: [codigo]
 *       properties:
 *         codigo:
 *           type: string
 *           minLength: 44
 *           maxLength: 44
 *           pattern: '^[0-9]{44}$'
 *           description: Código de barras bancário de 44 dígitos, moeda 9, DV geral válido e valor positivo; não aceita linha digitável.
 *     BoletoPagamentoSolicitacao:
 *       allOf:
 *         - $ref: '#/components/schemas/BoletoCodigo'
 *         - type: object
 *           required: [contaId]
 *           properties:
 *             contaId:
 *               type: string
 *               minLength: 24
 *               maxLength: 24
 *               pattern: '^[a-fA-F0-9]{24}$'
 *               description: Conta do usuário autenticado.
 *     BoletoValidado:
 *       type: object
 *       required: [codigo, valor, empresa, simulado]
 *       properties:
 *         codigo:
 *           type: string
 *         valor:
 *           type: number
 *           description: Valor em reais extraído do código de barras.
 *         empresa:
 *           type: string
 *           description: Nome fictício determinístico baseado no código do banco; não identifica nem certifica beneficiário real.
 *         simulado:
 *           type: boolean
 *           enum: [true]
 *     BoletoPagamento:
 *       allOf:
 *         - $ref: '#/components/schemas/BoletoValidado'
 *         - type: object
 *           required: [_id, conta, createdAt]
 *           properties:
 *             _id:
 *               type: string
 *               description: Identificador determinístico do pagamento.
 *             conta:
 *               type: string
 *             createdAt:
 *               type: string
 *               format: date-time
 *     BoletoErro:
 *       type: object
 *       required: [erro]
 *       properties:
 *         erro:
 *           type: string
 */

router.use(autenticar);

/**
 * @swagger
 * /boletos/validar:
 *   post:
 *     summary: Valida um código de barras bancário simulado
 *     description: A validação estrutural não identifica beneficiário, vencimento ou existência real do boleto. Valor e empresa enviados pelo cliente são rejeitados.
 *     tags: [Boletos]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BoletoCodigo'
 *     responses:
 *       200:
 *         description: Código válido para simulação
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BoletoValidado'
 *       400:
 *         description: Código inválido ou campos valor ou empresa fornecidos
 *       401:
 *         description: Token ausente ou inválido
 *       503:
 *         description: Autenticação não configurada
 */
router.post('/validar', validarBoleto);

/**
 * @swagger
 * /boletos/pagar:
 *   post:
 *     summary: Paga um boleto simulado com conta própria
 *     description: Revalida o código no servidor e rejeita valor e empresa fornecidos pelo cliente. O registro e o débito são atômicos e exigem MongoDB com suporte a transações (replica set ou cluster); não há fallback. Se o resultado for incerto, consulte o saldo e o histórico antes de tentar novamente.
 *     tags: [Boletos]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BoletoPagamentoSolicitacao'
 *     responses:
 *       200:
 *         description: Pagamento simulado registrado
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [mensagem, pagamento]
 *               properties:
 *                 mensagem:
 *                   type: string
 *                 pagamento:
 *                   $ref: '#/components/schemas/BoletoPagamento'
 *       400:
 *         description: Código, conta ou saldo inválido, dados não permitidos ou saldo insuficiente
 *       401:
 *         description: Token ausente ou inválido
 *       404:
 *         description: Conta não encontrada para o usuário autenticado
 *       409:
 *         description: Código já pago pelo usuário
 *       500:
 *         description: Pagamento não confirmado; consulte saldos e histórico antes de tentar novamente
 *       503:
 *         description: Autenticação não configurada
 */
router.post('/pagar', pagarBoleto);

/**
 * @swagger
 * /boletos:
 *   get:
 *     summary: Lista pagamentos simulados do usuário autenticado
 *     tags: [Boletos]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Histórico de pagamentos do titular
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/BoletoPagamento'
 *       401:
 *         description: Token ausente ou inválido
 *       500:
 *         description: Falha ao consultar o histórico
 *       503:
 *         description: Autenticação não configurada
 */
router.get('/', listarBoletos);

export default router;
