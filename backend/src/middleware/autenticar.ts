import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export function autenticar(req: Request, res: Response, next: NextFunction): void {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    res.status(503).json({ erro: 'Autenticação não configurada' });
    return;
  }

  const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) {
    res.status(401).json({ erro: 'Token ausente ou inválido' });
    return;
  }

  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.id !== 'string' ||
        !/^[a-f\d]{24}$/i.test(payload.id) || typeof payload.exp !== 'number') {
      res.status(401).json({ erro: 'Token ausente ou inválido' });
      return;
    }
    res.locals.usuarioId = payload.id.toLowerCase();
  } catch {
    res.status(401).json({ erro: 'Token ausente ou inválido' });
    return;
  }

  next();
}
