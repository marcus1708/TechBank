import { Request, Response } from 'express';
import Conta from '../models/Conta';
import Poupanca from '../models/poupanca.model';
import MovimentacaoPoupanca from '../models/movimentacaoPoupanca.model';

const LIMITE_CENTAVOS = 1_000_000_000_000;
type Tipo = 'guardar' | 'resgatar';

class ErroPoupanca extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

class CriacaoConcorrente extends Error {}

function centavos(valor: unknown, saldoExistente = false): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) return null;
  const resultado = Math.round(valor * 100);
  const diferenca = Math.abs(resultado / 100 - valor);
  const tolerancia = saldoExistente ? Math.min(Number.EPSILON * Math.max(1, Math.abs(valor)) * 4, 0.000001) : 0;
  if (!Number.isSafeInteger(resultado) || resultado > LIMITE_CENTAVOS || diferenca > tolerancia) return null;
  return resultado;
}

export const consultarPoupanca = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const usuario = res.locals.usuarioId;
    const poupanca = await Poupanca.findOne({ _id: usuario, usuario });
    if (!poupanca) return res.status(200).json({ saldo: 0, movimentacoes: [] });
    if (!Number.isSafeInteger(poupanca.saldoCentavos) || poupanca.saldoCentavos < 0 || poupanca.saldoCentavos > LIMITE_CENTAVOS) {
      throw new Error('Saldo inválido');
    }
    const movimentacoes = await MovimentacaoPoupanca.find({ usuario }).sort({ createdAt: -1, _id: -1 });
    return res.status(200).json({
      saldo: poupanca.saldoCentavos / 100,
      movimentacoes: movimentacoes.map(item => ({
        _id: item._id.toString(),
        tipo: item.tipo,
        valor: item.valorCentavos / 100,
        conta: item.conta.toString(),
        createdAt: item.createdAt.toISOString(),
      })),
    });
  } catch {
    return res.status(500).json({ erro: 'Não foi possível consultar o cofrinho' });
  }
};

async function movimentar(req: Request, res: Response, tipo: Tipo): Promise<Response> {
  const contaId = req.body?.contaId;
  const valorCentavos = centavos(req.body?.valor);
  if (typeof contaId !== 'string' || contaId.length !== 24 || !/^[a-f\d]{24}$/i.test(contaId)) {
    return res.status(400).json({ erro: 'Selecione uma conta válida' });
  }
  if (valorCentavos === null || valorCentavos <= 0) {
    return res.status(400).json({ erro: 'Valor inválido' });
  }

  const usuario = res.locals.usuarioId;
  try {
    for (let tentativa = 0; ; tentativa++) {
      try {
        await Poupanca.db.transaction(async session => {
          const conta = await Conta.findOne({ _id: contaId, usuario }).session(session);
          if (!conta) throw new ErroPoupanca(404, 'Conta não encontrada');
          const saldoConta = centavos(conta.saldo, true);
          if (saldoConta === null) throw new ErroPoupanca(400, 'Saldo da conta inválido');

          let poupanca = await Poupanca.findOne({ _id: usuario, usuario }).session(session);
          const saldoPoupanca = poupanca ? poupanca.saldoCentavos : 0;
          if (!Number.isSafeInteger(saldoPoupanca) || saldoPoupanca < 0 || saldoPoupanca > LIMITE_CENTAVOS) {
            throw new ErroPoupanca(400, 'Saldo do cofrinho inválido');
          }
          if (tipo === 'guardar' && saldoConta < valorCentavos) throw new ErroPoupanca(400, 'Saldo insuficiente');
          if (tipo === 'resgatar' && saldoPoupanca < valorCentavos) throw new ErroPoupanca(400, 'Saldo insuficiente');
          const novoSaldoConta = saldoConta + (tipo === 'guardar' ? -valorCentavos : valorCentavos);
          const novoSaldoPoupanca = saldoPoupanca + (tipo === 'guardar' ? valorCentavos : -valorCentavos);
          if (novoSaldoConta > LIMITE_CENTAVOS || novoSaldoPoupanca > LIMITE_CENTAVOS) {
            throw new ErroPoupanca(400, 'Limite de saldo excedido');
          }

          if (!poupanca) {
            try {
              [poupanca] = await Poupanca.create([{ _id: usuario, usuario, saldoCentavos: 0 }], { session });
            } catch (error: any) {
              if (error?.code === 11000 && error?.keyPattern?._id === 1) throw new CriacaoConcorrente();
              throw error;
            }
          }

          const contaAtualizada = await Conta.findOneAndUpdate(
            { _id: contaId, usuario, saldo: { $eq: conta.saldo, ...(tipo === 'guardar' ? { $gte: valorCentavos / 100 } : {}) } },
            { $set: { saldo: novoSaldoConta / 100 } },
            { new: true, session }
          );
          if (!contaAtualizada) throw new Error('Conta alterada durante a movimentação');
          const poupancaAtualizada = await Poupanca.findOneAndUpdate(
            { _id: usuario, usuario, saldoCentavos: { $eq: saldoPoupanca, ...(tipo === 'resgatar' ? { $gte: valorCentavos } : {}) } },
            { $set: { saldoCentavos: novoSaldoPoupanca } },
            { new: true, session }
          );
          if (!poupancaAtualizada) throw new Error('Cofrinho alterado durante a movimentação');
          await MovimentacaoPoupanca.create([{ usuario, tipo, valorCentavos, conta: contaId }], { session });
        });
        break;
      } catch (error) {
        if (error instanceof CriacaoConcorrente && tentativa < 2) continue;
        throw error;
      }
    }
    return res.status(200).json({ mensagem: tipo === 'guardar' ? 'Valor guardado com sucesso' : 'Valor resgatado com sucesso' });
  } catch (error) {
    if (error instanceof ErroPoupanca) return res.status(error.status).json({ erro: error.message });
    return res.status(500).json({ erro: 'Não foi possível confirmar a movimentação. Consulte os saldos antes de tentar novamente.' });
  }
}

export const guardar = (req: Request, res: Response): Promise<Response> => movimentar(req, res, 'guardar');
export const resgatar = (req: Request, res: Response): Promise<Response> => movimentar(req, res, 'resgatar');
