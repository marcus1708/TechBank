import { Router } from 'express';
import { autenticar } from '../middleware/autenticar';

import {
  criarCartaoVirtual,
  listarCartoesVirtuais,
  bloquearCartaoVirtual,
  desbloquearCartaoVirtual,
  excluirCartaoVirtual,
  aumentarLimiteCartaoVirtual,
  consultarLimiteCartaoVirtual
} from '../controllers/cartaoVirtual.controller';

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Cartão Virtual
 *   description: Gerenciamento de cartões virtuais
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     CartaoVirtual:
 *       type: object
 *       required:
 *         - usuario
 *       properties:
 *         usuario:
 *           type: string
 *
 *         numero:
 *           type: string
 *
 *         cvv:
 *           type: string
 *
 *         validade:
 *           type: string
 *
 *         limite:
 *           type: number
 *
 *         bloqueado:
 *           type: boolean
 */

/**
 * @swagger
 * /cartoes:
 *   post:
 *     summary: Cria um cartão virtual
 *     tags: [Cartão Virtual]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CartaoVirtual'
 *
 *     responses:
 *       201:
 *         description: Cartão criado com sucesso
 */
router.post('/', autenticar, criarCartaoVirtual);

/**
 * @swagger
 * /cartoes:
 *   get:
 *     summary: Lista cartões virtuais
 *     tags: [Cartão Virtual]
 *
 *     responses:
 *       200:
 *         description: Lista de cartões
 */
router.get('/', autenticar, listarCartoesVirtuais);

/**
 * @swagger
 * /cartoes/{id}/bloquear:
 *   patch:
 *     summary: Bloqueia um cartão virtual
 *     tags: [Cartão Virtual]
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
 *         description: Cartão bloqueado com sucesso
 *
 *       404:
 *         description: Cartão não encontrado
 */

router.patch('/:id/bloquear', autenticar, bloquearCartaoVirtual);
/**
 * @swagger
 * /cartoes/{id}/desbloquear:
 *   patch:
 *     summary: Desbloqueia um cartão virtual
 *     tags: [Cartão Virtual]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Cartão desbloqueado
 */
router.patch('/:id/desbloquear', autenticar, desbloquearCartaoVirtual);

/**
 * @swagger
 * /cartoes/{id}:
 *   delete:
 *     summary: Exclui um cartão virtual
 *     tags: [Cartão Virtual]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Cartão excluído com sucesso
 */
router.delete('/:id', autenticar, excluirCartaoVirtual);

/**
 * @swagger
 * /cartoes/{id}/limite:
 *   patch:
 *     summary: Atualiza o limite do cartão
 *     tags: [Cartão Virtual]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               limite:
 *                 type: number
 *     responses:
 *       200:
 *         description: Limite atualizado
 */
router.patch('/:id/limite', autenticar, aumentarLimiteCartaoVirtual);

/**
 * @swagger
 * /cartoes/{id}/limite:
 *   get:
 *     summary: Consulta o limite do cartão
 *     tags: [Cartão Virtual]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Limite retornado com sucesso
 */
router.get('/:id/limite', autenticar, consultarLimiteCartaoVirtual);

/**
 * @swagger
 * /cartoes:
 *   get:
 *     summary: Lista todos os cartões virtuais
 *     tags: [Cartão Virtual]
 *     responses:
 *       200:
 *         description: Lista de cartões retornada
 */
router.get('/', autenticar, listarCartoesVirtuais);
export default router;