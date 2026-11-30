import { Request, Response } from 'express';
import User from '../models/User'; // ajuste o caminho conforme o seu projeto
import jwt from 'jsonwebtoken';

export const cadastrarUsuario = async (req: Request, res: Response) => {
  const { nome, email, profissao, idade, senha } = req.body;

  if (!senha || typeof senha !== 'string') {
    return res.status(400).json({ mensagem: 'Senha deve ser uma string válida' });
  }

  try {
    const usuarioExistente = await User.findOne({ $or: [{ nome }, { email }] });
    if (usuarioExistente) {
      return res.status(400).json({ mensagem: 'Usuário já existe' });
    }

    const novoUsuario = await User.create({
      nome,
      email,
      profissao,
      idade,
      senha, // sem criptografia
    });

    return res.status(201).json({ id: novoUsuario._id, mensagem: 'Usuário cadastrado com sucesso' });
  } catch {
    return res.status(500).json({ mensagem: 'Erro ao cadastrar usuário' });
  }
};
export const loginUsuario = async (req: Request, res: Response) => {
  try {
    const { email, senha } = req.body;

    const usuario = await User.findOne({ email });

    if (!usuario) {
      return res.status(404).json({ mensagem: 'Usuário não encontrado' });
    }

    if (usuario.senha !== senha) {  // Se usar bcrypt, aqui muda
      return res.status(400).json({ mensagem: 'Credenciais inválidas' });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret || jwtSecret.length < 32) {
      return res.status(503).json({ mensagem: 'Autenticação não configurada' });
    }

    const token = jwt.sign(
      { id: usuario._id, email: usuario.email },
      jwtSecret,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    return res.status(200).json({
      mensagem: 'Login realizado com sucesso',
      token,
      usuario: {
        id: usuario._id.toString(),
        nome: usuario.nome,
        email: usuario.email,
        profissao: usuario.profissao,
        idade: usuario.idade
      }
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ mensagem: 'Erro interno do servidor' });
  }
};
export const buscarUsuarioPorId = async (req: Request, res: Response) => {
  if (req.params.id.toLowerCase() !== res.locals.usuarioId) {
    return res.status(404).json({ mensagem: 'Usuário nao encontrado' });
  }

  try {
    const usuario = await User.findById(res.locals.usuarioId).select('nome email profissao idade criadoEm');
    if (!usuario) {
      return res.status(404).json({ mensagem: 'Usuário nao encontrado' });
    }
    res.json(usuario);
  } catch {
    return res.status(404).json({ mensagem: 'Usuário nao encontrado' });
  }
};

export const listarUsuarios = async (_req: Request, res: Response) => {
  try {
    const usuarios = await User.find({ _id: res.locals.usuarioId }).select('nome email profissao idade criadoEm');
    res.status(200).json(usuarios);
  } catch {
    res.status(500).json({ mensagem: 'Erro ao buscar usuários' });
  }
};

export const atualizarUsuario = async (req: Request, res: Response) => {
  if (req.params.id.toLowerCase() !== res.locals.usuarioId) {
    return res.status(404).json({ mensagem: 'Usuario com ID inválido' });
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ mensagem: 'Dados de atualização inválidos' });
  }

  const camposPermitidos = ['nome', 'email', 'profissao', 'idade', 'senha', 'criadoEm'];
  const atualizacao: Record<string, unknown> = {};
  for (const campo of camposPermitidos) {
    if (Object.prototype.hasOwnProperty.call(req.body, campo)) {
      atualizacao[campo] = req.body[campo];
    }
  }

  try {
    const usuario = await User.findByIdAndUpdate(res.locals.usuarioId, { $set: atualizacao }, { new: true });
    if (!usuario) {
      return res.status(404).json({ mensagem: 'Usuario com ID inválido' });
    }
    res.status(200).json({ mensagem: 'Usuário atualizado com sucesso' });
  } catch {
    return res.status(404).json({ mensagem: 'Usuario com ID inválido' });
  }
};

export const atualizarParcialUsuario = async (req: Request, res: Response) => {
  return atualizarUsuario(req, res);
};

export const deletarUsuario = async (req: Request, res: Response) => {
  if (req.params.id.toLowerCase() !== res.locals.usuarioId) {
    return res.status(404).json({ mensagem: 'Usuario já excluído' });
  }

  try {
    const usuario = await User.findByIdAndDelete(res.locals.usuarioId);
    if (!usuario) {
      return res.status(404).json({ mensagem: 'Usuario já excluído' });
    }
    res.status(200).json({ mensagem: 'Usuário excluído com sucesso' });
  } catch {
    return res.status(400).json({ mensagem: 'Usuario com ID inválido' });
  }
};
