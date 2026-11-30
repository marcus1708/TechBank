import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Pix from '../models/Pix';
import Conta from '../models/Conta';
import User from '../models/User';

class PixController {
  async transferir(req: Request, res: Response): Promise<void> {
    try {
      const { remetente, destinatario, valor, descricao, contaOrigemId } = req.body;
      const temContaOrigem = Object.prototype.hasOwnProperty.call(req.body, 'contaOrigemId');

      if (temContaOrigem && (typeof contaOrigemId !== 'string' || contaOrigemId.length !== 24 || !/^[a-f\d]{24}$/i.test(contaOrigemId))) {
        res.status(400).json({ erro: 'ID da conta de origem inválido' });
        return;
      }

      if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) {
        res.status(400).json({ erro: 'Valor inválido' });
        return;
      }

      if (descricao !== undefined && typeof descricao !== 'string') {
        res.status(400).json({ erro: 'Descrição inválida' });
        return;
      }

      if (typeof remetente !== 'string' || !/^[a-f\d]{24}$/i.test(remetente) ||
          typeof destinatario !== 'string' || !/^[a-f\d]{24}$/i.test(destinatario)) {
        res.status(400).json({ erro: 'IDs de usuários inválidos' });
        return;
      }

      if (new mongoose.Types.ObjectId(remetente).equals(destinatario)) {
        res.status(400).json({ erro: 'Remetente e destinatário devem ser diferentes' });
        return;
      }

      const [contasRemetente, contasDestinatario] = await Promise.all([
        temContaOrigem
          ? Conta.findOne({ _id: contaOrigemId, usuario: res.locals.usuarioId }).then(conta => conta ? [conta] : [])
          : Conta.find({ usuario: remetente }).limit(2),
        Conta.find({ usuario: destinatario }).limit(2),
      ]);

      if (!contasRemetente.length || !contasDestinatario.length) {
        res.status(404).json({ erro: 'Conta não encontrada' });
        return;
      }

      if (contasRemetente.length > 1) {
        res.status(409).json({ erro: 'Usuário possui mais de uma conta vinculada' });
        return;
      }

      if (contasDestinatario.length > 1) {
        res.status(409).json({ erro: 'Destinatário possui mais de uma conta vinculada' });
        return;
      }

      const [contaRemetente] = contasRemetente;
      const [contaDestinatario] = contasDestinatario;

      if (contaRemetente.saldo < valor) {
        res.status(400).json({ erro: 'Saldo insuficiente' });
        return;
      }

      contaRemetente.saldo -= valor;
      contaDestinatario.saldo += valor;

      await contaRemetente.save();
      await contaDestinatario.save();

      const pix = await Pix.create({ remetente, destinatario, valor, descricao });
      res.status(201).json({ ...pix.toObject(), mensagem: 'Pix enviado com sucesso' });
    } catch {
      res.status(500).json({ erro: 'Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente.' });
    }
  }

  async extrato(req: Request, res: Response): Promise<void> {
    try {
      const { usuarioId } = req.params;

      const enviados = await Pix.find({ remetente: usuarioId });
      const recebidos = await Pix.find({ destinatario: usuarioId });

      res.status(200).json({ enviados, recebidos });
    } catch {
      res.status(500).json({ erro: 'Não foi possível consultar o extrato Pix' });
    }
  }
}

const pixController = new PixController();

// Exports nomeados esperados por pix.routes.ts
export const transferirPix = (req: Request, res: Response): Promise<void> =>
  pixController.transferir(req, res);

export const buscarExtratoPix = (req: Request, res: Response): Promise<void> =>
  pixController.extrato(req, res);

export const listarDestinatariosPix = async (_req: Request, res: Response): Promise<void> => {
  try {
    const usuarios = await User.find({ _id: { $ne: res.locals.usuarioId } }).select('_id nome').sort({ nome: 1, _id: 1 });
    res.set('Cache-Control', 'no-store');
    res.status(200).json(usuarios.map(usuario => ({ _id: usuario._id, nome: usuario.nome })));
  } catch {
    res.status(500).json({ erro: 'Não foi possível carregar os destinatários' });
  }
};

// Mantém também a exportação padrão, caso outro arquivo já a utilize.
export default pixController;
