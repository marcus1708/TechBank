import { createHash } from 'crypto';
import { Request, Response } from 'express';
import Conta from '../models/Conta';
import PagamentoBoleto, { IPagamentoBoleto } from '../models/boleto.model';

const LIMITE_CENTAVOS = 1_000_000_000_000;
const ERRO_PAGAMENTO = 'Não foi possível confirmar o pagamento. Consulte os saldos e o histórico antes de tentar novamente.';

class ErroBoleto extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function analisarCodigo(codigo: unknown): { codigo: string; valorCentavos: number; empresa: string } | null {
  if (typeof codigo !== 'string' || codigo.length !== 44 || !/^[0-9]{44}$/.test(codigo) || codigo[3] !== '9') return null;

  let soma = 0;
  let peso = 2;
  for (let i = codigo.length - 1; i >= 0; i--) {
    if (i === 4) continue;
    soma += Number(codigo[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resultado = 11 - (soma % 11);
  const digito = resultado === 0 || resultado === 10 || resultado === 11 ? 1 : resultado;
  const valorCentavos = Number(codigo.slice(9, 19));
  if (Number(codigo[4]) !== digito || valorCentavos <= 0) return null;
  return { codigo, valorCentavos, empresa: `Empresa fictícia - banco ${codigo.slice(0, 3)}` };
}

function saldoEmCentavos(valor: unknown): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) return null;
  const centavos = Math.round(valor * 100);
  const tolerancia = Math.min(Number.EPSILON * Math.max(1, Math.abs(valor)) * 4, 0.000001);
  if (!Number.isSafeInteger(centavos) || centavos > LIMITE_CENTAVOS || Math.abs(centavos / 100 - valor) > tolerancia) return null;
  return centavos;
}

function pagamentoPublico(pagamento: IPagamentoBoleto) {
  return {
    _id: pagamento._id,
    codigo: pagamento.codigo,
    valor: pagamento.valorCentavos / 100,
    empresa: pagamento.empresa,
    conta: pagamento.conta.toString(),
    createdAt: pagamento.createdAt.toISOString(),
    simulado: true as const,
  };
}

function possuiDadosFornecidos(body: any): boolean {
  return body != null && (Object.prototype.hasOwnProperty.call(body, 'valor') || Object.prototype.hasOwnProperty.call(body, 'empresa'));
}

export const validarBoleto = async (req: Request, res: Response): Promise<Response> => {
  const boleto = analisarCodigo(req.body?.codigo);
  if (!boleto || possuiDadosFornecidos(req.body)) return res.status(400).json({ erro: 'Código de boleto inválido ou dados não permitidos' });
  res.set('Cache-Control', 'no-store');
  return res.status(200).json({ codigo: boleto.codigo, valor: boleto.valorCentavos / 100, empresa: boleto.empresa, simulado: true });
};

export const pagarBoleto = async (req: Request, res: Response): Promise<Response> => {
  const boleto = analisarCodigo(req.body?.codigo);
  if (!boleto || possuiDadosFornecidos(req.body)) return res.status(400).json({ erro: 'Código de boleto inválido ou dados não permitidos' });
  const contaId = req.body?.contaId;
  if (typeof contaId !== 'string' || contaId.length !== 24 || !/^[a-f0-9]{24}$/i.test(contaId)) {
    return res.status(400).json({ erro: 'Selecione uma conta válida' });
  }

  const usuario = res.locals.usuarioId;
  const id = createHash('sha256').update(`${usuario}:${boleto.codigo}`).digest('hex');
  try {
    const pagamento = await PagamentoBoleto.db.transaction(async session => {
      const conta = await Conta.findOne({ _id: contaId, usuario }).session(session);
      if (!conta) throw new ErroBoleto(404, 'Conta não encontrada');

      let registro: IPagamentoBoleto;
      try {
        [registro] = await PagamentoBoleto.create([{
          _id: id, usuario, codigo: boleto.codigo, valorCentavos: boleto.valorCentavos,
          empresa: boleto.empresa, conta: contaId,
        }], { session });
      } catch (error: any) {
        if (error?.code === 11000 && (error?.keyPattern?._id === 1 || error?.keyValue?._id === id)) {
          throw new ErroBoleto(409, 'Boleto simulado já pago para este usuário');
        }
        throw error;
      }

      const saldoCentavos = saldoEmCentavos(conta.saldo);
      if (saldoCentavos === null) throw new ErroBoleto(400, 'Saldo da conta inválido');
      if (saldoCentavos < boleto.valorCentavos) throw new ErroBoleto(400, 'Saldo insuficiente');
      const contaAtualizada = await Conta.findOneAndUpdate(
        { _id: contaId, usuario, saldo: { $eq: conta.saldo } },
        { $set: { saldo: (saldoCentavos - boleto.valorCentavos) / 100 } },
        { new: true, session }
      );
      if (!contaAtualizada) throw new Error('Conta alterada durante o pagamento');
      return pagamentoPublico(registro);
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ mensagem: 'Pagamento simulado realizado com sucesso', pagamento });
  } catch (error) {
    if (error instanceof ErroBoleto) return res.status(error.status).json({ erro: error.message });
    return res.status(500).json({ erro: ERRO_PAGAMENTO });
  }
};

export const listarBoletos = async (_req: Request, res: Response): Promise<Response> => {
  try {
    const pagamentos = await PagamentoBoleto.find({ usuario: res.locals.usuarioId }).sort({ createdAt: -1, _id: -1 });
    res.set('Cache-Control', 'no-store');
    return res.status(200).json(pagamentos.map(pagamentoPublico));
  } catch {
    return res.status(500).json({ erro: 'Não foi possível consultar o histórico de pagamentos' });
  }
};
