'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const mongoose = require('mongoose');
const { criarRepositorio, main, parseArgs, vincularConta } = require('../scripts/vincular-conta');

const contaId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const usuarioId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const outraContaId = 'cccccccccccccccccccccccc';
const outroUsuarioId = 'dddddddddddddddddddddddd';
const oid = (id) => new mongoose.Types.ObjectId(id);
const igual = (a, b) => a instanceof mongoose.Types.ObjectId && b instanceof mongoose.Types.ObjectId && a.equals(b);

function memoria({ contas = [{ _id: oid(contaId), titular: 'Maria', saldo: 100 }], usuarios = [{ _id: oid(usuarioId), nome: 'Maria' }], antesDeAtualizar } = {}) {
  let atualizacoes = 0;
  const db = {
    collection(nome) {
      const docs = nome === 'contas' ? contas : usuarios;
      return {
        async findOne(filtro) {
          return docs.find((doc) => Object.entries(filtro).every(([campo, valor]) => {
            if (valor && valor.$ne) return !igual(doc[campo], valor.$ne);
            return igual(doc[campo], valor);
          })) || null;
        },
        async updateOne(filtro, atualizacao) {
          atualizacoes++;
          if (antesDeAtualizar) antesDeAtualizar(contas);
          assert.deepEqual(filtro.$expr, { $in: [{ $type: '$usuario' }, ['missing', 'null']] });
          const conta = docs.find((doc) => igual(doc._id, filtro._id) &&
            doc.titular === filtro.titular && doc.usuario == null);
          if (!conta) return { matchedCount: 0, modifiedCount: 0 };
          Object.assign(conta, atualizacao.$set);
          return { matchedCount: 1, modifiedCount: 1 };
        }
      };
    }
  };
  return { repo: criarRepositorio(db), contas, atualizacoes: () => atualizacoes };
}

const executar = (ambiente, opcoes = {}) => vincularConta({ contaId, usuarioId, ...opcoes }, ambiente.repo);

describe('explicit account linking', () => {
  it('should link an unassigned account using an ObjectId', async () => {
    const ambiente = memoria();
    const resultado = await executar(ambiente, { aplicar: true });
    assert.deepEqual(resultado, { status: 'vinculada' });
    assert.ok(igual(ambiente.contas[0].usuario, oid(usuarioId)));
    assert.equal(ambiente.contas[0].saldo, 100);
  });

  it('should not update in preview mode', async () => {
    const ambiente = memoria();
    const resultado = await executar(ambiente);
    assert.deepEqual(resultado, { status: 'previa' });
    assert.equal(ambiente.atualizacoes(), 0);
    assert.equal(ambiente.contas[0].usuario, undefined);
  });

  it('should link an account with an explicit null user', async () => {
    const ambiente = memoria({ contas: [{ _id: oid(contaId), titular: 'Maria', usuario: null }] });
    await executar(ambiente, { aplicar: true });
    assert.ok(igual(ambiente.contas[0].usuario, oid(usuarioId)));
  });

  it('should reject another account linked to the same user', async () => {
    const ambiente = memoria({ contas: [
      { _id: oid(contaId), titular: 'Maria' },
      { _id: oid(outraContaId), titular: 'Maria', usuario: oid(usuarioId) }
    ] });
    await assert.rejects(executar(ambiente, { aplicar: true }), /outra conta vinculada/);
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should demonstrate that concurrent links to different accounts can bypass the conflict check', async () => {
    const ambiente = memoria({ contas: [
      { _id: oid(contaId), titular: 'Maria' },
      { _id: oid(outraContaId), titular: 'Maria' }
    ] });
    const buscarOutraConta = ambiente.repo.buscarOutraConta;
    let liberarConsultas;
    const consultasConcluidas = new Promise((resolve) => { liberarConsultas = resolve; });
    let consultas = 0;
    ambiente.repo.buscarOutraConta = async (...args) => {
      const resultado = await buscarOutraConta(...args);
      if (++consultas === 2) liberarConsultas();
      await consultasConcluidas;
      return resultado;
    };
    const resultados = await Promise.all([
      executar(ambiente, { aplicar: true }),
      executar(ambiente, { contaId: outraContaId, aplicar: true })
    ]);
    assert.deepEqual(resultados, [{ status: 'vinculada' }, { status: 'vinculada' }]);
    assert.equal(ambiente.contas.filter((conta) => igual(conta.usuario, oid(usuarioId))).length, 2);
  });

  it('should reject a missing account', async () => {
    const ambiente = memoria({ contas: [] });
    await assert.rejects(executar(ambiente, { aplicar: true }), /Conta não encontrada/);
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should reject a missing user', async () => {
    const ambiente = memoria({ usuarios: [] });
    await assert.rejects(executar(ambiente, { aplicar: true }), /Usuário não encontrado/);
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should reject a different account holder name', async () => {
    const ambiente = memoria({ usuarios: [{ _id: oid(usuarioId), nome: 'Outra pessoa' }] });
    await assert.rejects(executar(ambiente, { aplicar: true }), /não corresponde/);
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should reject an empty holder name even if both names match', async () => {
    const ambiente = memoria({ contas: [{ _id: oid(contaId), titular: '  ' }], usuarios: [{ _id: oid(usuarioId), nome: '  ' }] });
    await assert.rejects(executar(ambiente, { aplicar: true }), /não corresponde/);
  });

  it('should not overwrite another user reference', async () => {
    const ambiente = memoria({ contas: [{ _id: oid(contaId), titular: 'Maria', usuario: oid(outroUsuarioId) }] });
    await assert.rejects(executar(ambiente, { aplicar: true }), /já possui outro vínculo/);
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should not overwrite a malformed non-null user reference', async () => {
    const ambiente = memoria({ contas: [{ _id: oid(contaId), titular: 'Maria', usuario: usuarioId }] });
    await assert.rejects(executar(ambiente, { aplicar: true }), /referência inválida/);
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should be idempotent when already linked to the same user', async () => {
    const ambiente = memoria({ contas: [{ _id: oid(contaId), titular: 'Maria', usuario: oid(usuarioId) }] });
    const resultado = await executar(ambiente, { aplicar: true });
    assert.deepEqual(resultado, { status: 'ja_vinculada' });
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should detect another linked account even when the target is already linked', async () => {
    const ambiente = memoria({ contas: [
      { _id: oid(contaId), titular: 'Maria', usuario: oid(usuarioId) },
      { _id: oid(outraContaId), titular: 'Maria', usuario: oid(usuarioId) }
    ] });
    await assert.rejects(executar(ambiente), /outra conta vinculada/);
  });

  it('should not overwrite a concurrently assigned user', async () => {
    const ambiente = memoria({ antesDeAtualizar: (contas) => { contas[0].usuario = oid(outroUsuarioId); } });
    await assert.rejects(executar(ambiente, { aplicar: true }), /concorrentemente/);
    assert.ok(igual(ambiente.contas[0].usuario, oid(outroUsuarioId)));
  });

  it('should not overwrite a concurrently assigned array containing null', async () => {
    const ambiente = memoria({ antesDeAtualizar: (contas) => { contas[0].usuario = [null, oid(outroUsuarioId)]; } });
    await assert.rejects(executar(ambiente, { aplicar: true }), /concorrentemente/);
    assert.ok(igual(ambiente.contas[0].usuario[1], oid(outroUsuarioId)));
  });

  it('should reject an account holder changed concurrently', async () => {
    const ambiente = memoria({ antesDeAtualizar: (contas) => { contas[0].titular = 'Outra pessoa'; } });
    await assert.rejects(executar(ambiente, { aplicar: true }), /concorrentemente/);
    assert.equal(ambiente.contas[0].usuario, undefined);
  });

  it('should propagate repository failures without attempting an update', async () => {
    const ambiente = memoria();
    ambiente.repo.buscarUsuario = async () => { throw new Error('database unavailable'); };
    await assert.rejects(executar(ambiente, { aplicar: true }), /database unavailable/);
    assert.equal(ambiente.atualizacoes(), 0);
  });

  it('should reject invalid identifiers and modes before accessing the repository', async () => {
    const repo = new Proxy({}, { get: () => { throw new Error('repository accessed'); } });
    for (const opcoes of [
      { contaId: '', usuarioId }, { contaId, usuarioId: '012345678901' },
      { contaId: null, usuarioId }, { contaId, usuarioId, aplicar: 'true' },
      { contaId: 'g'.repeat(24), usuarioId }
    ]) {
      await assert.rejects(vincularConta(opcoes, repo), /inválidos/);
    }
  });

  it('should accept only explicit CLI arguments and normalize valid identifiers', () => {
    assert.deepEqual(parseArgs([contaId.toUpperCase(), usuarioId, '--aplicar']), { contaId, usuarioId, aplicar: true });
    assert.deepEqual(parseArgs([contaId, usuarioId]), { contaId, usuarioId, aplicar: false });
    for (const args of [[], [contaId], [contaId, usuarioId, '--unknown'], [contaId, usuarioId, '--aplicar', '--aplicar']]) {
      assert.throws(() => parseArgs(args), /Uso:/);
    }
  });

  it('should warn operators about concurrent writes before attempting a connection', async (t) => {
    const aviso = t.mock.method(console, 'warn', () => {});
    t.mock.method(require('dotenv'), 'config', () => ({}));
    const conectar = t.mock.method(mongoose, 'connect', async () => { throw new Error('connection stopped'); });
    t.mock.method(mongoose, 'disconnect', async () => {});
    const mongoUrlAnterior = process.env.MONGO_URL;
    process.env.MONGO_URL = 'mongodb://example.invalid/test';
    try {
      await assert.rejects(main([contaId, usuarioId, '--aplicar']), /connection stopped/);
      assert.equal(conectar.mock.callCount(), 1);
      assert.equal(aviso.mock.callCount(), 1);
      assert.match(aviso.mock.calls[0].arguments[0], /interrompa todas as escritas.*não é atômica.*Pix rejeitar/);
    } finally {
      if (mongoUrlAnterior === undefined) delete process.env.MONGO_URL;
      else process.env.MONGO_URL = mongoUrlAnterior;
    }
  });

  it('should reject invalid CLI input without connecting or displaying credentials', () => {
    const resultado = spawnSync(process.execPath, [require.resolve('../scripts/vincular-conta'), 'invalid', usuarioId], {
      encoding: 'utf8', env: { ...process.env, MONGO_URL: 'mongodb://secret-user:secret-password@invalid.example/test' }, timeout: 5000
    });
    assert.equal(resultado.status, 1);
    assert.match(resultado.stderr, /Uso:/);
    assert.doesNotMatch(resultado.stdout + resultado.stderr, /secret-user|secret-password/);
  });
});
