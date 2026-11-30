import { Request, Response } from 'express';
import CartaoVirtual from '../models/cartaoVirtual.model';

function cartaoPublico(cartao: any): Record<string, unknown> {
  const dados = cartao.toObject ? cartao.toObject() : { ...cartao };
  delete dados.cvv;
  if (typeof dados.numero === 'string') {
    dados.numero = `•••• •••• •••• ${dados.numero.slice(-4)}`;
  }
  return dados;
}

function gerarNumeroCartao(): string {
  let numero = '';

  for (let i = 0; i < 16; i++) {
    numero += Math.floor(Math.random() * 10);
  }

  return numero;
}

function gerarCVV(): string {
  return Math.floor(100 + Math.random() * 900).toString();
}

function gerarValidade(): string {
  const data = new Date();
  const ano = data.getFullYear() + 5;
  const mes = String(data.getMonth() + 1).padStart(2, '0');

  return `${mes}/${String(ano).slice(-2)}`;
}

export const criarCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { usuario, limite } = req.body;
    const usuarioId = res.locals.usuarioId;

    if (usuario !== undefined &&
        (typeof usuario !== 'string' || usuario.toLowerCase() !== usuarioId)) {
      res.status(403).json({ erro: 'Usuário diferente do autenticado' });
      return;
    }

    const cartao = await CartaoVirtual.create({
      usuario: usuarioId,
      numero: gerarNumeroCartao(),
      cvv: gerarCVV(),
      validade: gerarValidade(),
      limite
    });

    res.status(201).json({ ...cartaoPublico(cartao), mensagem: 'Cartão virtual criado com sucesso' });
  } catch {
    res.status(500).json({ erro: 'Não foi possível criar o cartão virtual' });
  }
};

export const listarCartoesVirtuais = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const cartoes = await CartaoVirtual.find({ usuario: res.locals.usuarioId });
    const cartoesPublicos = cartoes.map(cartaoPublico);
    res.status(200).json(cartoesPublicos);
  } catch {
    res.status(500).json({ erro: 'Não foi possível listar os cartões virtuais' });
  }
};

export const bloquearCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    const cartao = await CartaoVirtual.findOneAndUpdate(
      { _id: id, usuario: res.locals.usuarioId },
      { bloqueado: true },
      { new: true }
    );

    if (!cartao) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    res.status(200).json({ ...cartaoPublico(cartao), mensagem: 'Cartão bloqueado com sucesso' });
  } catch {
    res.status(500).json({ erro: 'Não foi possível bloquear o cartão' });
  }
};

export const desbloquearCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    const cartao = await CartaoVirtual.findOneAndUpdate(
      { _id: id, usuario: res.locals.usuarioId },
      { bloqueado: false },
      { new: true }
    );

    if (!cartao) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    res.status(200).json({ ...cartaoPublico(cartao), mensagem: 'Cartão desbloqueado com sucesso' });
  } catch {
    res.status(500).json({ erro: 'Não foi possível desbloquear o cartão' });
  }
};

export const excluirCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    const cartao = await CartaoVirtual.findOneAndDelete({ _id: id, usuario: res.locals.usuarioId });

    if (!cartao) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    res.status(200).json({
      mensagem: 'Cartão excluído com sucesso'
    });
  } catch {
    res.status(500).json({ erro: 'Não foi possível excluir o cartão' });
  }
};

export const aumentarLimiteCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }
    const { limite } = req.body;

    const cartao = await CartaoVirtual.findOneAndUpdate(
      { _id: id, usuario: res.locals.usuarioId },
      { limite },
      { new: true, runValidators: true }
    );

    if (!cartao) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    res.status(200).json(cartaoPublico(cartao));
  } catch {
    res.status(500).json({ erro: 'Não foi possível atualizar o limite do cartão' });
  }
};

export const consultarLimiteCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    const cartao = await CartaoVirtual.findOne({ _id: id, usuario: res.locals.usuarioId });

    if (!cartao) {
      res.status(404).json({ erro: 'Cartão não encontrado' });
      return;
    }

    res.status(200).json({ limite: cartao.limite });
  } catch {
    res.status(500).json({ erro: 'Não foi possível consultar o limite do cartão' });
  }
};
