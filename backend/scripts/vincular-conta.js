'use strict';

const path = require('node:path');
const mongoose = require('mongoose');

class VinculacaoError extends Error {}

function validarId(id) {
  return typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);
}

function parseArgs(args) {
  if ((args.length !== 2 && args.length !== 3) ||
      !validarId(args[0]) || !validarId(args[1]) ||
      (args.length === 3 && args[2] !== '--aplicar')) {
    throw new VinculacaoError('Uso: node scripts/vincular-conta.js <contaId> <usuarioId> [--aplicar]');
  }
  return { contaId: args[0].toLowerCase(), usuarioId: args[1].toLowerCase(), aplicar: args.length === 3 };
}

function criarRepositorio(db) {
  const contas = db.collection('contas');
  const usuarios = db.collection('users');
  const objectId = (id) => new mongoose.Types.ObjectId(id);

  return {
    buscarConta: (id) => contas.findOne({ _id: objectId(id) }, { projection: { titular: 1, usuario: 1 } }),
    buscarUsuario: (id) => usuarios.findOne({ _id: objectId(id) }, { projection: { nome: 1 } }),
    buscarOutraConta: (contaId, usuarioId) => contas.findOne({
      _id: { $ne: objectId(contaId) }, usuario: objectId(usuarioId)
    }, { projection: { _id: 1 } }),
    vincular: (contaId, usuarioId, titular) => contas.updateOne({
      _id: objectId(contaId), titular,
      $expr: { $in: [{ $type: '$usuario' }, ['missing', 'null']] }
    }, { $set: { usuario: objectId(usuarioId) } })
  };
}

async function vincularConta({ contaId, usuarioId, aplicar = false }, repositorio) {
  if (!validarId(contaId) || !validarId(usuarioId) || typeof aplicar !== 'boolean') {
    throw new VinculacaoError('IDs ou modo de execução inválidos.');
  }
  contaId = contaId.toLowerCase();
  usuarioId = usuarioId.toLowerCase();

  const conta = await repositorio.buscarConta(contaId);
  if (!conta) throw new VinculacaoError('Conta não encontrada.');
  const usuario = await repositorio.buscarUsuario(usuarioId);
  if (!usuario) throw new VinculacaoError('Usuário não encontrado.');
  if (typeof conta.titular !== 'string' || conta.titular.trim() === '' ||
      typeof usuario.nome !== 'string' || conta.titular !== usuario.nome) {
    throw new VinculacaoError('O titular da conta não corresponde ao nome do usuário.');
  }

  const jaVinculada = conta.usuario instanceof mongoose.Types.ObjectId &&
    conta.usuario.toHexString() === usuarioId;
  if (conta.usuario != null && !jaVinculada) {
    throw new VinculacaoError('A conta já possui outro vínculo ou uma referência inválida.');
  }
  if (await repositorio.buscarOutraConta(contaId, usuarioId)) {
    throw new VinculacaoError('O usuário já possui outra conta vinculada.');
  }
  if (jaVinculada) return { status: 'ja_vinculada' };
  if (!aplicar) return { status: 'previa' };

  const resultado = await repositorio.vincular(contaId, usuarioId, conta.titular);
  if (resultado.matchedCount !== 1) {
    throw new VinculacaoError('A conta foi alterada concorrentemente; execute novamente a prévia.');
  }
  return { status: 'vinculada' };
}

async function main(args) {
  const opcoes = parseArgs(args);
  console.warn('ATENÇÃO: durante --aplicar, interrompa todas as escritas em contas e usuários, inclusive cadastros e outras migrações. A verificação de conflitos entre contas não é atômica; contas duplicadas fazem o Pix rejeitar a operação.');
  require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
  if (!process.env.MONGO_URL) throw new VinculacaoError('MONGO_URL não configurada.');

  try {
    await mongoose.connect(process.env.MONGO_URL);
    const resultado = await vincularConta(opcoes, criarRepositorio(mongoose.connection.db));
    const mensagens = {
      previa: 'Prévia: vínculo válido; nenhuma alteração realizada. Use --aplicar para vincular.',
      vinculada: 'Conta vinculada ao usuário.',
      ja_vinculada: 'Conta já vinculada ao usuário; nenhuma alteração realizada.'
    };
    console.log(mensagens[resultado.status]);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof VinculacaoError ? error.message : 'Falha ao conectar ou processar a vinculação.');
    process.exitCode = 1;
  });
}

module.exports = { VinculacaoError, criarRepositorio, main, parseArgs, vincularConta };
