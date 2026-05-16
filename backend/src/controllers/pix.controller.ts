import { Request, Response } from 'express';

import Pix from '../models/Pix';
import Conta from '../models/Conta';

class PixController {

    async transferir(req: Request, res: Response): Promise<Response> {

        try {

            const {
                remetente,
                destinatario,
                valor,
                descricao
            } = req.body;

            if (valor <= 0) {
                return res.status(400).json({
                    erro: 'Valor inválido'
                });
            }

            const contaRemetente = await Conta.findOne({
                usuario: remetente
            });

            const contaDestinatario = await Conta.findOne({
                usuario: destinatario
            });

            if (!contaRemetente || !contaDestinatario) {

                return res.status(404).json({
                    erro: 'Conta não encontrada'
                });

            }

            if (contaRemetente.saldo < valor) {

                return res.status(400).json({
                    erro: 'Saldo insuficiente'
                });

            }

            contaRemetente.saldo -= valor;
            contaDestinatario.saldo += valor;

            await contaRemetente.save();
            await contaDestinatario.save();

            const pix = await Pix.create({
                remetente,
                destinatario,
                valor,
                descricao
            });

            return res.status(201).json(pix);

        } catch (error: any) {

            return res.status(500).json({
                erro: error.message
            });

        }

    }

    async extrato(req: Request, res: Response): Promise<Response> {

        try {

            const { usuarioId } = req.params;

            const enviados = await Pix.find({
                remetente: usuarioId
            });

            const recebidos = await Pix.find({
                destinatario: usuarioId
            });

            return res.status(200).json({
                enviados,
                recebidos
            });

        } catch (error: any) {

            return res.status(500).json({
                erro: error.message
            });

        }

    }

}

export default new PixController();