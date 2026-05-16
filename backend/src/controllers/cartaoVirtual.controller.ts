import { Request, Response } from 'express';

import CartaoVirtual from '../models/cartaoVirtual.model';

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
): Promise<Response> => {

  try {

    const { usuario, limite } = req.body;

    const cartao = await CartaoVirtual.create({
      usuario,
      numero: gerarNumeroCartao(),
      cvv: gerarCVV(),
      validade: gerarValidade(),
      limite
    });

    return res.status(201).json(cartao);

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};

export const listarCartoesVirtuais = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const cartoes = await CartaoVirtual.find();

    return res.status(200).json(cartoes);

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};

export const bloquearCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    const cartao = await CartaoVirtual.findByIdAndUpdate(
      id,
      {
        bloqueado: true
      },
      {
        new: true
      }
    );

    if (!cartao) {

      return res.status(404).json({
        erro: 'Cartão não encontrado'
      });

    }

    return res.status(200).json(cartao);

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }
export const desbloquearCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    const cartao = await CartaoVirtual.findByIdAndUpdate(
      id,
      {
        bloqueado: false
      },
      {
        new: true
      }
    );

    if (!cartao) {

      return res.status(404).json({
        erro: 'Cartão não encontrado'
      });

    }

    return res.status(200).json(cartao);

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};

export const excluirCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    const cartao = await CartaoVirtual.findByIdAndDelete(id);

    if (!cartao) {

      return res.status(404).json({
        erro: 'Cartão não encontrado'
      });

    }

    return res.status(200).json({
      mensagem: 'Cartão excluído com sucesso'
    });

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};

export const aumentarLimiteCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    const { limite } = req.body;

    const cartao = await CartaoVirtual.findByIdAndUpdate(
      id,
      {
        limite
      },
      {
        new: true
      }
    );

    if (!cartao) {

      return res.status(404).json({
        erro: 'Cartão não encontrado'
      });

    }

    return res.status(200).json(cartao);

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};

export const consultarLimiteCartaoVirtual = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    const cartao = await CartaoVirtual.findById(id);

    if (!cartao) {

      return res.status(404).json({
        erro: 'Cartão não encontrado'
      });

    }

    return res.status(200).json({
      limite: cartao.limite
    });

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};