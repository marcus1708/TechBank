import { Router } from 'express';
import {
  cadastrarUsuario,
  loginUsuario,
  buscarUsuarioPorId,
  listarUsuarios,
  atualizarUsuario,
  atualizarParcialUsuario,
  deletarUsuario,
} from '../controllers/user.controller';
import { autenticar } from '../middleware/autenticar';

const router = Router();

/**
 * @swagger
 * tags:
 *   name: Usuários
 *   description: CRUD de Usuários
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     Usuario:
 *       type: object
 *       required:
 *         - nome
 *         - email
 *         - profissao
 *         - idade
 *         - senha
 *       properties:
 *         nome:
 *           type: string
 *         email:
 *           type: string
 *         profissao:
 *           type: string
 *         idade:
 *           type: integer
 *         senha:
 *           type: string
 *           writeOnly: true
 *     UsuarioPublico:
 *       type: object
 *       properties:
 *         _id:
 *           type: string
 *         nome:
 *           type: string
 *         email:
 *           type: string
 *         profissao:
 *           type: string
 *         idade:
 *           type: integer
 *         criadoEm:
 *           type: string
 *           format: date-time
 *     UsuarioAtualizacao:
 *       type: object
 *       properties:
 *         nome:
 *           type: string
 *         email:
 *           type: string
 *         profissao:
 *           type: string
 *         idade:
 *           type: integer
 *         senha:
 *           type: string
 *           writeOnly: true
 *         criadoEm:
 *           type: string
 *           format: date-time
 */

/**
 * @swagger
 * /users:
 *   post:
 *     summary: Cria um novo usuário
 *     tags: [Usuários]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Usuario'
 *     responses:
 *       201:
 *         description: Usuário criado com sucesso
 *       404:
 *         description: Usuário já existe
 */
router.post('/', cadastrarUsuario);

/**
 * @swagger
 * /users/login:
 *   post:
 *     summary: Realiza login de usuário
 *     tags: [Usuários]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - senha
 *             properties:
 *               email:
 *                 type: string
 *               senha:
 *                 type: string
 *     responses:
 *       200:
 *         description: Login realizado com sucesso
 *       401:
 *         description: Credenciais inválidas
 */
router.post('/login', loginUsuario);

router.use(autenticar);

/**
 * @swagger
 * /users/{id}:
 *   get:
 *     summary: Busca o usuário autenticado por ID
 *     tags: [Usuários]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Usuário encontrado
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/UsuarioPublico'
 *       401:
 *         description: Token ausente ou inválido
 *       404:
 *         description: Usuário não encontrado
 */
router.get('/:id', buscarUsuarioPorId);

/**
 * @swagger
 * /users:
 *   get:
 *     summary: Lista apenas o usuário autenticado
 *     tags: [Usuários]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Usuário autenticado ou lista vazia se não encontrado
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/UsuarioPublico'
 *       401:
 *         description: Token ausente ou inválido
 *       500:
 *         description: Erro ao buscar usuários
 */
router.get('/', listarUsuarios);  

/**
 * @swagger
 * /users/{id}:
 *   put:
 *     summary: Atualiza o usuário autenticado por ID
 *     tags: [Usuários]
 *     security:
 *       - bearerAuth: []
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
 *             $ref: '#/components/schemas/UsuarioAtualizacao'
 *     responses:
 *       200:
 *         description: Usuário atualizado com sucesso
 *       400:
 *         description: Dados de atualização inválidos
 *       401:
 *         description: Token ausente ou inválido
 *       404:
 *         description: Usuário com ID inválido
 */
router.put('/:id', atualizarUsuario);

/**
 * @swagger
 * /users/{id}:
 *   patch:
 *     summary: Atualiza parcialmente o usuário autenticado
 *     tags: [Usuários]
 *     security:
 *       - bearerAuth: []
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
 *             $ref: '#/components/schemas/UsuarioAtualizacao'
 *     responses:
 *       200:
 *         description: Usuário atualizado com sucesso
 *       400:
 *         description: Dados de atualização inválidos
 *       401:
 *         description: Token ausente ou inválido
 *       404:
 *         description: Usuário com ID inválido
 */
router.patch('/:id', atualizarParcialUsuario);

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     summary: Deleta o usuário autenticado por ID
 *     tags: [Usuários]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Usuário excluído com sucesso
 *       400:
 *         description: ID inválido
 *       401:
 *         description: Token ausente ou inválido
 *       404:
 *         description: Usuário não encontrado
 */
router.delete('/:id', deletarUsuario);

export default router;
