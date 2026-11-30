import { Request, Response } from 'express';
import Conta from '../models/Conta';
import Usuario from "../models/User";

// POST /bill - Criar conta
export const criarConta = async (req: Request, res: Response) => {

  const { titular, saldo } = req.body;

  try {

    const usuario = await Usuario.findOne({ _id: res.locals.usuarioId });

    if (!usuario) {

      return res.status(400).json({
        mensagem: "Usuário não encontrado."
      });

    }

    const novaConta = new Conta({
      titular,
      saldo,
      usuario: usuario._id
    });

    await novaConta.save();

    res.status(201).json({
      mensagem: "Conta cadastrada com sucesso",
      id: novaConta._id
    });

  } catch (error) {

    console.error("Erro ao criar conta:", error);

    res.status(500).json({
      mensagem: "Erro ao criar conta."
    });

  }

};

// GET /bill/:id - Buscar conta específica
export const buscarContaPorId = async (
  req: Request,
  res: Response
) => {

  try {

    const conta = await Conta.findOne({ _id: req.params.id, usuario: res.locals.usuarioId });

    if (!conta) {

      return res.status(404).json({
        mensagem: 'Conta não encontrada'
      });

    }

    res.status(200).json(conta);

  } catch (error) {

    res.status(500).json({
      mensagem: 'Erro ao buscar conta'
    });

  }

};

// GET /bill - Buscar todas as contas
export const buscarTodasContas = async (
  _req: Request,
  res: Response
) => {

  try {

    const contas = await Conta.find({ usuario: res.locals.usuarioId });

    res.status(200).json(contas);

  } catch (error) {

    res.status(500).json({
      mensagem: 'Erro ao buscar contas'
    });

  }

};

// PUT /bill/:id - Saque
export const atualizarSaldoSaque = async (
  req: Request,
  res: Response
) => {

  const { id } = req.params;
  const { valor } = req.body;

  try {

    const conta = await Conta.findOne({ _id: id, usuario: res.locals.usuarioId });

    if (!conta) {

      return res.status(404).json({
        mensagem: 'Conta não encontrada'
      });

    }

    if (conta.saldo < valor) {

      return res.status(400).json({
        mensagem: 'Saldo insuficiente'
      });

    }

    const saldoAnterior = conta.saldo;
    conta.saldo -= valor;
    await conta.validate();

    const contaAtualizada = await Conta.findOneAndUpdate(
      { _id: id, usuario: res.locals.usuarioId, saldo: { $eq: saldoAnterior } },
      { $set: { saldo: conta.saldo } },
      { new: true }
    );

    if (!contaAtualizada) {
      return res.status(409).json({ mensagem: 'Saldo alterado durante a operação' });
    }

    res.status(200).json({
      mensagem: 'Saque realizado com sucesso',
      conta: contaAtualizada
    });

  } catch (error) {

    res.status(500).json({
      mensagem: 'Erro ao atualizar saldo'
    });

  }

};

// PATCH /bill/:id - Depósito
export const atualizarSaldoDeposito = async (
  req: Request,
  res: Response
) => {

  const { id } = req.params;
  const { valor } = req.body;

  try {

    const conta = await Conta.findOne({ _id: id, usuario: res.locals.usuarioId });

    if (!conta) {

      return res.status(404).json({
        mensagem: 'Conta não encontrada'
      });

    }

    if (valor <= 0) {

      return res.status(400).json({
        mensagem: 'Valor deve ser maior que zero'
      });

    }

    const saldoAnterior = conta.saldo;
    conta.saldo += valor;
    await conta.validate();

    const contaAtualizada = await Conta.findOneAndUpdate(
      { _id: id, usuario: res.locals.usuarioId, saldo: { $eq: saldoAnterior } },
      { $set: { saldo: conta.saldo } },
      { new: true }
    );

    if (!contaAtualizada) {
      return res.status(409).json({ mensagem: 'Saldo alterado durante a operação' });
    }

    res.status(200).json({
      mensagem: 'Depósito realizado com sucesso',
      conta: contaAtualizada
    });

  } catch (error) {

    res.status(500).json({
      mensagem: 'Erro ao atualizar saldo'
    });

  }

};

// DELETE /bill/:id - Excluir conta
export const excluirConta = async (
  req: Request,
  res: Response
) => {

  const { id } = req.params;

  try {

    const conta = await Conta.findOneAndDelete({ _id: id, usuario: res.locals.usuarioId });

    if (!conta) {

      return res.status(404).json({
        mensagem: "Conta não encontrada."
      });

    }

    res.status(200).json({
      mensagem: "Conta excluída com sucesso"
    });

  } catch (error) {

    console.error("Erro ao excluir conta:", error);

    res.status(500).json({
      mensagem: "Erro ao excluir conta."
    });

  }

};

// GET /bill/:id/saldo - Consultar saldo
export const consultarSaldo = async (
  req: Request,
  res: Response
) => {

  const { id } = req.params;

  try {

    const conta = await Conta.findOne({ _id: id, usuario: res.locals.usuarioId });

    if (!conta) {

      return res.status(404).json({
        mensagem: 'Conta não encontrada'
      });

    }

    res.status(200).json({
      saldo: conta.saldo
    });

  } catch (error) {

    res.status(500).json({
      mensagem: 'Erro ao consultar saldo'
    });

  }

};