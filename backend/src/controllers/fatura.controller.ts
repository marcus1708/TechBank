import { Request, Response } from 'express';

import Fatura from '../models/fatura.model';
import CartaoVirtual from '../models/cartaoVirtual.model';
import Conta from '../models/Conta';

class ErroPagamento extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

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

    const cartao = /^[a-f\d]{24}$/i.test(id)
      ? await CartaoVirtual.findOne({ _id: id, usuario: res.locals.usuarioId })
      : null;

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

    return res.status(201).json({ ...compra.toObject(), mensagem: 'Compra realizada com sucesso' });

  } catch {

    return res.status(500).json({
      erro: 'Não foi possível realizar a compra'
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

    const cartao = /^[a-f\d]{24}$/i.test(id)
      ? await CartaoVirtual.findOne({ _id: id, usuario: res.locals.usuarioId })
      : null;

    if (!cartao) {
      return res.status(404).json({ erro: 'Cartão não encontrado' });
    }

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

  } catch {

    return res.status(500).json({
      erro: 'Não foi possível consultar a fatura'
    });

  }

};

// PATCH - Pagar fatura
export const pagarFatura = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { id } = req.params;
  const contaId = req.body?.contaId;

  try {
    const cartao = /^[a-f\d]{24}$/i.test(id)
      ? await CartaoVirtual.findOne({ _id: id, usuario: res.locals.usuarioId })
      : null;
    if (!cartao) {
      return res.status(404).json({ erro: 'Cartão não encontrado' });
    }
    if (typeof contaId !== 'string' || !/^[a-f\d]{24}$/i.test(contaId)) {
      return res.status(400).json({ erro: 'Selecione uma conta válida' });
    }

    await Fatura.db.transaction(async session => {
      const conta = await Conta.findOne({ _id: contaId, usuario: res.locals.usuarioId }).session(session);
      if (!conta) throw new ErroPagamento(404, 'Conta não encontrada');

      const compras = await Fatura.find({ cartao: id, paga: false }).session(session);
      if (compras.length === 0) throw new ErroPagamento(400, 'Não há fatura em aberto');
      const valoresEmCentavos = compras.map(compra => Math.round(compra.valor * 100));
      if (compras.some((compra, indice) => !Number.isFinite(compra.valor) || compra.valor <= 0 ||
          !Number.isSafeInteger(valoresEmCentavos[indice]) ||
          Math.abs(compra.valor * 100 - valoresEmCentavos[indice]) > 0.000001)) {
        throw new ErroPagamento(400, 'A fatura contém valores inválidos');
      }
      const totalEmCentavos = valoresEmCentavos.reduce((soma, valor) => soma + valor, 0);
      if (!Number.isSafeInteger(totalEmCentavos) || totalEmCentavos <= 0) {
        throw new ErroPagamento(400, 'A fatura contém valores inválidos');
      }
      const total = totalEmCentavos / 100;

      const contaDebitada = await Conta.findOneAndUpdate(
        { _id: contaId, usuario: res.locals.usuarioId, saldo: { $gte: total } },
        { $inc: { saldo: -total } },
        { new: true, session }
      );
      if (!contaDebitada) throw new ErroPagamento(400, 'Saldo insuficiente');

      const atualizacao = await Fatura.updateMany(
        { _id: { $in: compras.map(compra => compra._id) }, cartao: id, paga: false },
        { $set: { paga: true } },
        { session }
      );
      if (atualizacao.modifiedCount !== compras.length) throw new Error('Falha ao atualizar a fatura');
    });

    return res.status(200).json({ mensagem: 'Fatura paga com sucesso' });
  } catch (error: any) {
    if (error instanceof ErroPagamento) return res.status(error.status).json({ erro: error.message });
    return res.status(500).json({ erro: 'Não foi possível concluir o pagamento da fatura' });
  }
};