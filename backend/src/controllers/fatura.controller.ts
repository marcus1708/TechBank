import { Request, Response } from 'express';

import Fatura from '../models/fatura.model';
import CartaoVirtual from '../models/cartaoVirtual.model';

// POST - Criar compra no cartão
export const criarCompraCartao = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    const {
      descricao,
      valor
    } = req.body;

    const cartao = await CartaoVirtual.findById(id);

    if (!cartao) {

      return res.status(404).json({
        erro: 'Cartão não encontrado'
      });

    }

    if (cartao.bloqueado) {

      return res.status(400).json({
        erro: 'Cartão bloqueado'
      });

    }

    const comprasPendentes = await Fatura.find({
      cartao: id,
      paga: false
    });

    const totalFatura = comprasPendentes.reduce(
      (acc, item) => acc + item.valor,
      0
    );

    const limiteDisponivel =
      cartao.limite - totalFatura;

    if (valor > limiteDisponivel) {

      return res.status(400).json({
        erro: 'Limite insuficiente'
      });

    }

    const compra = await Fatura.create({
      cartao: id,
      descricao,
      valor
    });

    return res.status(201).json(compra);

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};

// GET - Consultar fatura
export const consultarFatura = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    const compras = await Fatura.find({
      cartao: id,
      paga: false
    });

    const total = compras.reduce(
      (acc, item) => acc + item.valor,
      0
    );

    return res.status(200).json({
      total,
      compras
    });

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};

// PATCH - Pagar fatura
export const pagarFatura = async (
  req: Request,
  res: Response
): Promise<Response> => {

  try {

    const { id } = req.params;

    await Fatura.updateMany(
      {
        cartao: id,
        paga: false
      },
      {
        paga: true
      }
    );

    return res.status(200).json({
      mensagem: 'Fatura paga com sucesso'
    });

  } catch (error: any) {

    return res.status(500).json({
      erro: error.message
    });

  }

};