'use strict';

require('ts-node/register');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Conta = require('../src/models/Conta').default;
const mongoose = Conta.base;
const Pix = require('../src/models/Pix').default;
const Usuario = require('../src/models/User').default;
const { criarConta } = require('../src/controllers/conta.controller');
const { transferirPix } = require('../src/controllers/pix.controller');

const remetente = 'abcdef0123456789abcdef01';
const destinatario = '1234567890abcdef12345678';

function response() {
  return {
    statusCode: undefined,
    body: undefined,
    locals: { usuarioId: remetente },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function mockCadastro(t, usuario) {
  const findOne = t.mock.method(Usuario, 'findOne', async () => usuario);
  const save = t.mock.method(Conta.prototype, 'save', async function () {
    return this;
  });
  return { findOne, save };
}

function mockPix(t, options = {}) {
  const contaRemetente = new Conta({ titular: 'Remetente', usuario: remetente, saldo: 100 });
  const contaDestinatario = new Conta({ titular: 'Destinatário', usuario: destinatario, saldo: 20 });
  const limitCalls = [];
  const findOne = t.mock.method(Conta, 'findOne', async (filter) => {
    if (options.findOneError) throw options.findOneError;
    const contas = options.contasRemetente ?? [contaRemetente];
    return contas.find((conta) => conta._id?.toString().toLowerCase() === filter._id.toLowerCase() &&
      conta.usuario?.toString() === filter.usuario) ?? null;
  });
  const find = t.mock.method(Conta, 'find', (filter) => ({
    limit(limit) {
      limitCalls.push({ filter, limit });
      if (options.findError) return Promise.reject(options.findError);
      if (filter.usuario === remetente) {
        return Promise.resolve(options.contasRemetente ?? [contaRemetente]);
      }
      if (filter.usuario === destinatario) {
        return Promise.resolve(options.contasDestinatario ?? [contaDestinatario]);
      }
      throw new Error(`Unexpected account query: ${JSON.stringify(filter)}`);
    },
  }));
  const save = t.mock.method(Conta.prototype, 'save', async function () {
    return this;
  });
  const pix = new Pix({ remetente, destinatario, valor: 30, descricao: 'transferência' });
  const create = t.mock.method(Pix, 'create', async () => pix);
  return { contaRemetente, contaDestinatario, find, findOne, limitCalls, save, create, pix };
}

function assertNoTransferWrites(mocks) {
  assert.equal(mocks.save.mock.callCount(), 0, 'account balances must not be saved');
  assert.equal(mocks.create.mock.callCount(), 0, 'Pix must not be recorded');
}

describe('account schema', () => {
  it('should store the optional user reference as a User ObjectId', () => {
    const path = Conta.schema.path('usuario');
    const conta = new Conta({ titular: 'Ana', usuario: remetente });

    assert.equal(path.instance, 'ObjectId');
    assert.equal(path.options.ref, 'User');
    assert.ok(conta.usuario instanceof mongoose.Types.ObjectId);
    assert.equal(conta.usuario.toString(), remetente);
    assert.equal(conta.saldo, 0);
    assert.equal(conta.validateSync(), undefined);
    assert.equal(new Conta({ titular: 'Ana' }).validateSync(), undefined);
  });
});

describe('account registration', () => {
  it('should save the account with the registered user id', async (t) => {
    const userId = new mongoose.Types.ObjectId(remetente);
    const mocks = mockCadastro(t, { _id: userId, nome: 'Ana' });
    const res = response();

    await criarConta({ body: { titular: 'Ana', saldo: 50 } }, res);

    assert.equal(res.statusCode, 201);
    assert.deepEqual(mocks.findOne.mock.calls[0].arguments, [{ _id: remetente }]);
    assert.equal(mocks.findOne.mock.callCount(), 1);
    assert.equal(mocks.save.mock.callCount(), 1);
    const conta = mocks.save.mock.calls[0].this;
    assert.equal(conta.titular, 'Ana');
    assert.equal(conta.saldo, 50);
    assert.ok(conta.usuario.equals(userId));
    assert.ok(res.body.id.equals(conta._id));
  });

  it('should reject an authenticated user who no longer exists without saving', async (t) => {
    const mocks = mockCadastro(t, null);
    const res = response();

    await criarConta({ body: { titular: 'Ana', saldo: 50 } }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(mocks.findOne.mock.callCount(), 1);
    assert.equal(mocks.save.mock.callCount(), 0);
  });

  it('should return an error without saving when user lookup fails', async (t) => {
    const mocks = mockCadastro(t, null);
    mocks.findOne.mock.mockImplementation(async () => { throw new Error('database unavailable'); });
    t.mock.method(console, 'error', () => {});
    const res = response();

    await criarConta({ body: { titular: 'Ana', saldo: 50 } }, res);

    assert.equal(res.statusCode, 500);
    assert.equal(mocks.save.mock.callCount(), 0);
  });

  it('should return an error when saving the account fails', async (t) => {
    const mocks = mockCadastro(t, { _id: new mongoose.Types.ObjectId(remetente), nome: 'Ana' });
    mocks.save.mock.mockImplementation(async () => { throw new Error('database unavailable'); });
    t.mock.method(console, 'error', () => {});
    const res = response();

    await criarConta({ body: { titular: 'Ana', saldo: 50 } }, res);

    assert.equal(res.statusCode, 500);
    assert.equal(mocks.save.mock.callCount(), 1);
  });
});

describe('Pix transfer', () => {
  it('should resolve user accounts, save balances and record the transfer', async (t) => {
    const mocks = mockPix(t);
    const res = response();
    const body = { remetente, destinatario, valor: 30, descricao: 'transferência' };

    await transferirPix({ body }, res);

    assert.equal(res.statusCode, 201);
    assert.deepEqual(mocks.limitCalls, [
      { filter: { usuario: remetente }, limit: 2 },
      { filter: { usuario: destinatario }, limit: 2 },
    ]);
    assert.equal(mocks.find.mock.callCount(), 2);
    assert.equal(mocks.contaRemetente.saldo, 70);
    assert.equal(mocks.contaDestinatario.saldo, 50);
    assert.equal(mocks.save.mock.callCount(), 2);
    assert.equal(mocks.save.mock.calls[0].this, mocks.contaRemetente);
    assert.equal(mocks.save.mock.calls[1].this, mocks.contaDestinatario);
    assert.equal(mocks.create.mock.callCount(), 1);
    assert.deepEqual(mocks.create.mock.calls[0].arguments, [body]);
    assert.deepEqual(res.body, { ...mocks.pix.toObject(), mensagem: 'Pix enviado com sucesso' });
  });

  it('should debit the selected account when the sender has multiple accounts', async (t) => {
    const primeira = new Conta({ titular: 'Primeira', usuario: remetente, saldo: 90 });
    const segunda = new Conta({ titular: 'Segunda', usuario: remetente, saldo: 100 });
    const mocks = mockPix(t, { contasRemetente: [primeira, segunda] });
    const res = response();
    const body = { remetente: remetente.toUpperCase(), destinatario, valor: 30, contaOrigemId: segunda._id.toString().toUpperCase() };

    await transferirPix({ body }, res);

    assert.equal(res.statusCode, 201);
    assert.deepEqual(mocks.findOne.mock.calls[0].arguments, [{ _id: body.contaOrigemId, usuario: res.locals.usuarioId }]);
    assert.equal(mocks.findOne.mock.callCount(), 1);
    assert.deepEqual(mocks.limitCalls, [{ filter: { usuario: destinatario }, limit: 2 }]);
    assert.equal(primeira.saldo, 90);
    assert.equal(segunda.saldo, 70);
    assert.equal(mocks.contaDestinatario.saldo, 50);
    assert.equal(mocks.save.mock.callCount(), 2);
    assert.equal(mocks.save.mock.calls[0].this, segunda);
    assert.equal(mocks.save.mock.calls[1].this, mocks.contaDestinatario);
    assert.deepEqual(mocks.create.mock.calls[0].arguments, [{ remetente: body.remetente, destinatario, valor: 30, descricao: undefined }]);
    assert.equal(mocks.create.mock.callCount(), 1);
  });

  it('should use the selected account when it is the only sender account', async (t) => {
    const mocks = mockPix(t);
    const res = response();
    const contaOrigemId = mocks.contaRemetente._id.toString();

    await transferirPix({ body: { remetente, destinatario, valor: 30, contaOrigemId } }, res);

    assert.equal(res.statusCode, 201);
    assert.deepEqual(mocks.findOne.mock.calls[0].arguments, [{ _id: contaOrigemId, usuario: remetente }]);
    assert.equal(mocks.contaRemetente.saldo, 70);
    assert.equal(mocks.contaDestinatario.saldo, 50);
    assert.equal(mocks.save.mock.callCount(), 2);
    assert.equal(mocks.create.mock.callCount(), 1);
  });

  for (const [name, contaOrigemId] of [
    ['undefined', undefined], ['null', null], ['empty', ''], ['short', 'abcdef0123456789abcdef0'],
    ['long', 'abcdef0123456789abcdef012'], ['non-hexadecimal', 'g'.repeat(24)],
    ['whitespace', ` ${remetente}`], ['trailing newline', `${remetente}\n`],
    ['number', 123], ['array', [remetente]], ['ObjectId object', new mongoose.Types.ObjectId(remetente)],
  ]) {
    it(`should reject ${name} source account id without queries or writes`, async (t) => {
      const mocks = mockPix(t);
      const res = response();

      await transferirPix({ body: { remetente, destinatario, valor: 30, contaOrigemId } }, res);

      assert.equal(res.statusCode, 400);
      assert.equal(mocks.findOne.mock.callCount(), 0);
      assert.equal(mocks.find.mock.callCount(), 0);
      assertNoTransferWrites(mocks);
    });
  }

  for (const kind of ['other user', 'nonexistent']) {
    it(`should return the same 404 for a ${kind} source account without writes`, async (t) => {
      const outraConta = new Conta({ titular: 'Outra', usuario: destinatario, saldo: 100 });
      const contaOrigemId = kind === 'other user' ? outraConta._id.toString() : new mongoose.Types.ObjectId().toString();
      const mocks = mockPix(t, { contasRemetente: [outraConta] });
      const res = response();

      await transferirPix({ body: { remetente, destinatario, valor: 30, contaOrigemId } }, res);

      assert.equal(res.statusCode, 404);
      assert.deepEqual(res.body, { erro: 'Conta não encontrada' });
      assert.deepEqual(mocks.findOne.mock.calls[0].arguments, [{ _id: contaOrigemId, usuario: res.locals.usuarioId }]);
      assert.equal(outraConta.saldo, 100);
      assert.equal(mocks.contaDestinatario.saldo, 20);
      assertNoTransferWrites(mocks);
    });
  }

  it('should reject insufficient balance in the selected account without writes', async (t) => {
    const primeira = new Conta({ titular: 'Primeira', usuario: remetente, saldo: 100 });
    const segunda = new Conta({ titular: 'Segunda', usuario: remetente, saldo: 10 });
    const mocks = mockPix(t, { contasRemetente: [primeira, segunda] });
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 30, contaOrigemId: segunda._id.toString() } }, res);

    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { erro: 'Saldo insuficiente' });
    assert.equal(primeira.saldo, 100);
    assert.equal(segunda.saldo, 10);
    assert.equal(mocks.contaDestinatario.saldo, 20);
    assertNoTransferWrites(mocks);
  });

  it('should reject an ambiguous destination even when a source account is selected', async (t) => {
    const primeiroDestino = new Conta({ titular: 'Destino 1', usuario: destinatario, saldo: 20 });
    const segundoDestino = new Conta({ titular: 'Destino 2', usuario: destinatario, saldo: 40 });
    const mocks = mockPix(t, { contasDestinatario: [primeiroDestino, segundoDestino] });
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 30, contaOrigemId: mocks.contaRemetente._id.toString() } }, res);

    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body, { erro: 'Destinatário possui mais de uma conta vinculada' });
    assert.equal(mocks.contaRemetente.saldo, 100);
    assert.equal(primeiroDestino.saldo, 20);
    assert.equal(segundoDestino.saldo, 40);
    assertNoTransferWrites(mocks);
  });

  it('should allow transferring the entire selected account balance', async (t) => {
    const mocks = mockPix(t);
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 100, contaOrigemId: mocks.contaRemetente._id.toString() } }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(mocks.contaRemetente.saldo, 0);
    assert.equal(mocks.contaDestinatario.saldo, 120);
    assert.equal(mocks.save.mock.callCount(), 2);
    assert.equal(mocks.create.mock.callCount(), 1);
  });

  it('should return 404 without writes when the selected source exists but the destination does not', async (t) => {
    const mocks = mockPix(t, { contasDestinatario: [] });
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 30, contaOrigemId: mocks.contaRemetente._id.toString() } }, res);

    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.body, { erro: 'Conta não encontrada' });
    assert.equal(mocks.contaRemetente.saldo, 100);
    assertNoTransferWrites(mocks);
  });

  it('should return an error without writes when selected account lookup fails', async (t) => {
    const mocks = mockPix(t, { findOneError: new Error('private database details') });
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 30, contaOrigemId: mocks.contaRemetente._id.toString() } }, res);

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { erro: 'Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente.' });
    assertNoTransferWrites(mocks);
  });

  for (const [name, descricao] of [
    ['object', { mensagem: 'transferência' }],
    ['array', ['transferência']],
    ['number', 123],
  ]) {
    it(`should reject a ${name} description without writes`, async (t) => {
      const mocks = mockPix(t);
      const res = response();

      await transferirPix({ body: { remetente, destinatario, valor: 30, descricao } }, res);

      assertNoTransferWrites(mocks);
      assert.equal(res.statusCode, 400);
      assert.ok(res.body && typeof res.body === 'object');
    });
  }

  for (const [name, valor] of [
    ['missing', undefined], ['null', null], ['zero', 0], ['negative', -1],
    ['numeric string', '30'], ['NaN', NaN], ['Infinity', Infinity], ['negative Infinity', -Infinity],
  ]) {
    it(`should reject ${name} amount without writes`, async (t) => {
      const mocks = mockPix(t);
      const res = response();

      await transferirPix({ body: { remetente, destinatario, valor } }, res);

      assert.equal(res.statusCode, 400);
      assert.equal(mocks.find.mock.callCount(), 0);
      assertNoTransferWrites(mocks);
    });
  }

  for (const field of ['remetente', 'destinatario']) {
    for (const [name, invalid] of [
      ['missing', undefined], ['null', null], ['empty', ''], ['short', 'abcdef0123456789abcdef0'],
      ['long', 'abcdef0123456789abcdef012'], ['non-hexadecimal', 'g'.repeat(24)],
      ['whitespace', ` ${remetente}`], ['number', 123],
      ['ObjectId object', new mongoose.Types.ObjectId(remetente)],
    ]) {
      it(`should reject ${name} ${field} without writes`, async (t) => {
        const mocks = mockPix(t);
        const res = response();
        const body = { remetente, destinatario, valor: 30, [field]: invalid };

        await transferirPix({ body }, res);

        assert.equal(res.statusCode, 400);
        assert.equal(mocks.find.mock.callCount(), 0);
        assertNoTransferWrites(mocks);
      });
    }
  }

  it('should reject the same user even when hexadecimal casing differs', async (t) => {
    const mocks = mockPix(t);
    const res = response();

    await transferirPix({ body: { remetente, destinatario: remetente.toUpperCase(), valor: 30 } }, res);

    assert.equal(res.statusCode, 400);
    assert.equal(mocks.find.mock.callCount(), 0);
    assertNoTransferWrites(mocks);
  });

  for (const field of ['contasRemetente', 'contasDestinatario']) {
    it(`should return 404 when ${field} is missing without writes`, async (t) => {
      const mocks = mockPix(t, { [field]: [] });
      const res = response();

      await transferirPix({ body: { remetente, destinatario, valor: 30 } }, res);

      assert.equal(res.statusCode, 404);
      assertNoTransferWrites(mocks);
    });

    it(`should return 409 when ${field} is ambiguous without writes`, async (t) => {
      const mocks = mockPix(t, { [field]: [{}, {}] });
      const res = response();

      await transferirPix({ body: { remetente, destinatario, valor: 30 } }, res);

      assert.equal(res.statusCode, 409);
      assert.deepEqual(res.body, {
        erro: field === 'contasRemetente'
          ? 'Usuário possui mais de uma conta vinculada'
          : 'Destinatário possui mais de uma conta vinculada',
      });
      assertNoTransferWrites(mocks);
    });
  }

  it('should preserve the sender conflict when both users have multiple accounts', async (t) => {
    const mocks = mockPix(t, { contasRemetente: [{}, {}], contasDestinatario: [{}, {}] });
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 30 } }, res);

    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body, { erro: 'Usuário possui mais de uma conta vinculada' });
    assertNoTransferWrites(mocks);
  });

  it('should reject insufficient balance without writes', async (t) => {
    const mocks = mockPix(t);
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 101 } }, res);

    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { erro: 'Saldo insuficiente' });
    assert.equal(mocks.contaRemetente.saldo, 100);
    assert.equal(mocks.contaDestinatario.saldo, 20);
    assertNoTransferWrites(mocks);
  });

  it('should return an unconfirmed status when recording Pix fails after saving balances', async (t) => {
    const mocks = mockPix(t);
    mocks.create.mock.mockImplementation(async () => { throw new Error('private database details'); });
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 30 } }, res);

    assert.equal(mocks.save.mock.callCount(), 2);
    assert.equal(mocks.create.mock.callCount(), 1);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { erro: 'Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente.' });
  });

  it('should return an error without writes when account lookup fails', async (t) => {
    const mocks = mockPix(t, { findError: new Error('database unavailable') });
    const res = response();

    await transferirPix({ body: { remetente, destinatario, valor: 30 } }, res);

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { erro: 'Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente.' });
    assertNoTransferWrites(mocks);
  });
});
