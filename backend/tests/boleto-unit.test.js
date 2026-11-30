'use strict';

require('ts-node/register');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Conta = require('../src/models/Conta').default;
const Pagamento = require('../src/models/boleto.model').default;
const { validarBoleto, pagarBoleto, listarBoletos } = require('../src/controllers/boleto.controller');
const { atualizarSaldoSaque, atualizarSaldoDeposito } = require('../src/controllers/conta.controller');
const router = require('../src/routes/boleto.routes').default;

// Synthetic vectors; these do not represent real payment instructions.
const code = '00191100000000012340000000000000000000000000';
const codeDv10 = '00191100000000012340000000000000000000000001';
const codeDv11 = '00191100000000012340000000000000000000000006';
const zeroValue = '00198100000000000000000000000000000000000000';
const wrongCurrency = '00181100000000012340000000000000000000000000';
const minimum = '00195100000000000010000000000000000000000000';
const maximum = '00191100099999999990000000000000000000000000';
const thirtyCents = '00197100000000000300000000000000000000000000';
const user = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const other = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const account = '111111111111111111111111';
const timestamp = '2024-01-01T00:00:00.000Z';
const uncertain = 'Não foi possível confirmar o pagamento. Consulte os saldos e o histórico antes de tentar novamente.';

function response(id = user) {
  return {
    locals: { usuarioId: id }, headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
async function invoke(handler, body, id = user) {
  const res = response(id);
  await handler({ body }, res);
  return res;
}
function query(execute) {
  return { session() { return this; }, sort() { return this; }, then(resolve, reject) { return Promise.resolve().then(execute).then(resolve, reject); } };
}
function matches(doc, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = doc[key];
    if (expected && typeof expected === 'object' && !(expected instanceof mongoose.Types.ObjectId)) {
      return Object.entries(expected).every(([op, value]) => {
        if (op === '$eq') return actual === value;
        throw new Error(`Unexpected condition ${op}`);
      });
    }
    return String(actual) === String(expected);
  });
}
function mockDb(t, options = {}) {
  const state = {
    accounts: [new Conta({ _id: account, titular: 'Test', usuario: options.owner || user, saldo: options.balance ?? 100 })],
    payments: [], calls: [], transactions: 0,
  };
  const collections = [[Conta, state.accounts], [Pagamento, state.payments]];
  let pending = Promise.resolve();
  t.mock.method(Pagamento.db, 'transaction', async (callback, settings) => {
    state.transactions++;
    state.calls.push({ method: 'transaction', settings });
    if (options.unsupported) throw new Error('private topology detail');
    const previous = pending;
    let release;
    pending = new Promise(resolve => { release = resolve; });
    await previous;
    const snapshots = collections.map(([Model, docs]) => docs.map(doc => new Model(doc.toObject())));
    try {
      const result = await callback({ id: state.transactions });
      if (options.commitError) throw new Error('private commit failure');
      return result;
    } catch (error) {
      collections.forEach(([, docs], index) => docs.splice(0, docs.length, ...snapshots[index]));
      throw error;
    } finally { release(); }
  });
  t.mock.method(Conta, 'findOne', filter => {
    state.calls.push({ method: 'accountFind', filter });
    return query(() => state.accounts.find(doc => matches(doc, filter)) || null);
  });
  t.mock.method(Conta, 'findOneAndUpdate', (filter, update, opts) => {
    state.calls.push({ method: 'accountUpdate', filter, update, opts });
    assert.ok(opts.session);
    return query(() => {
      if (options.failUpdate) throw new Error('private update failure');
      if (options.rejectUpdate) return null;
      const doc = state.accounts.find(item => matches(item, filter));
      if (!doc) return null;
      doc.set(update.$set);
      return doc;
    });
  });
  t.mock.method(Pagamento, 'create', async (values, opts) => {
    state.calls.push({ method: 'paymentCreate', values, opts });
    assert.ok(opts.session);
    if (options.failCreate) throw new Error('private insert failure');
    if (options.unrelatedDuplicate || state.payments.some(doc => doc._id === values[0]._id)) {
      const error = new Error('private duplicate');
      error.code = 11000;
      error.keyPattern = options.unrelatedDuplicate ? { codigo: 1 } : { _id: 1 };
      throw error;
    }
    const doc = new Pagamento({ ...values[0], createdAt: new Date(timestamp) });
    state.payments.push(doc);
    return [doc];
  });
  t.mock.method(Pagamento, 'find', filter => {
    state.calls.push({ method: 'paymentFind', filter });
    return query(() => {
      if (options.failList) throw new Error('private list failure');
      return state.payments.filter(doc => matches(doc, filter));
    });
  });
  return state;
}

describe('bank slip validation', () => {
  for (const [name, input, value] of [
    ['ordinary check digit', code, 12.34], ['remainder mapping to one for 10', codeDv10, 12.34],
    ['remainder mapping to one for 11', codeDv11, 12.34], ['one cent', minimum, 0.01], ['maximum code amount', maximum, 99999999.99],
  ]) {
    it(`should accept a valid ${name} and return only simulated information`, async () => {
      const res = await invoke(validarBoleto, { codigo: input });
      assert.equal(res.code, 200);
      assert.deepEqual(res.body, { codigo: input, valor: value, empresa: 'Empresa fictícia - banco 001', simulado: true });
      assert.equal(res.headers['Cache-Control'], 'no-store');
    });
  }
  for (const [name, input] of [
    ['missing', undefined], ['null', null], ['numeric', 123], ['empty', ''],
    ['43 digits', code.slice(1)], ['47 digits', code + '000'], ['whitespace', ' ' + code],
    ['newline suffix', code + '\n'], ['separator', code.slice(0, 20) + '.' + code.slice(21)],
    ['unicode digit', '０' + code.slice(1)], ['wrong check digit', code.slice(0, 4) + '2' + code.slice(5)],
    ['wrong currency with valid check digit', wrongCurrency], ['zero amount with valid check digit', zeroValue],
    ['unbounded length', '1'.repeat(10000)],
  ]) {
    it(`should reject ${name} without any transaction`, async t => {
      const db = mockDb(t);
      assert.equal((await invoke(validarBoleto, { codigo: input })).code, 400);
      assert.equal((await invoke(pagarBoleto, { codigo: input, contaId: account })).code, 400);
      assert.equal(db.transactions, 0);
      assert.deepEqual(db.calls, []);
    });
  }
  for (const field of ['valor', 'empresa']) {
    it(`should reject client-provided ${field} without database access`, async t => {
      const db = mockDb(t);
      const body = { codigo: code, contaId: account, [field]: null };
      assert.equal((await invoke(validarBoleto, body)).code, 400);
      assert.equal((await invoke(pagarBoleto, body)).code, 400);
      assert.deepEqual(db.calls, []);
    });
  }
});

describe('simulated payment transactions', () => {
  it('should record and debit exactly once with server-derived fields and the native deterministic id', async t => {
    const db = mockDb(t);
    const res = await invoke(pagarBoleto, { codigo: code, contaId: account, usuario: other });
    const id = createHash('sha256').update(`${user}:${code}`).digest('hex');
    assert.equal(res.code, 200);
    assert.deepEqual(res.body, {
      mensagem: 'Pagamento simulado realizado com sucesso',
      pagamento: { _id: id, codigo: code, valor: 12.34, empresa: 'Empresa fictícia - banco 001', conta: account, createdAt: timestamp, simulado: true },
    });
    assert.equal(db.accounts[0].saldo, 87.66);
    assert.equal(String(db.payments[0].usuario), user);
    assert.equal(db.payments[0].valorCentavos, 1234);
    assert.deepEqual(db.calls.find(c => c.method === 'accountUpdate').filter, { _id: account, usuario: user, saldo: { $eq: 100 } });
    assert.deepEqual(db.calls[0].settings, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    assert.equal(db.calls.some(c => c.method === 'paymentFind'), false);
  });
  it('should allow an equal balance that has a small negative floating point residue', async t => {
    const balance = 0.3 - Number.EPSILON / 4;
    const db = mockDb(t, { balance });
    const res = await invoke(pagarBoleto, { codigo: thirtyCents, contaId: account });
    assert.equal(res.code, 200);
    assert.equal(db.accounts[0].saldo, 0);
    assert.deepEqual(db.calls.find(c => c.method === 'accountUpdate').filter.saldo, { $eq: balance });
  });
  for (const value of ['', account + '\n', 'g'.repeat(24), 1, null, undefined]) {
    it(`should reject invalid account id ${JSON.stringify(value)} before transaction`, async t => {
      const db = mockDb(t);
      assert.equal((await invoke(pagarBoleto, { codigo: code, contaId: value })).code, 400);
      assert.equal(db.transactions, 0);
    });
  }
  it('should hide another user account and leave it unchanged', async t => {
    const db = mockDb(t, { owner: other });
    assert.equal((await invoke(pagarBoleto, { codigo: code, contaId: account, usuario: other })).code, 404);
    assert.equal(db.accounts[0].saldo, 100);
    assert.equal(db.payments.length, 0);
    assert.equal(db.calls.some(c => c.method === 'paymentCreate'), false);
  });
  for (const balance of [-1, 1.001, 1.000001, 10000000000.01, Infinity, NaN, null, '100']) {
    it(`should roll back when the existing balance is invalid: ${String(balance)}`, async t => {
      const db = mockDb(t);
      db.accounts[0]._doc.saldo = balance;
      assert.equal((await invoke(pagarBoleto, { codigo: code, contaId: account })).code, 400);
      assert.equal(db.payments.length, 0);
      assert.equal(db.calls.some(c => c.method === 'accountUpdate'), false);
    });
  }
  it('should roll back the record for insufficient funds', async t => {
    const db = mockDb(t, { balance: 12.33 });
    assert.equal((await invoke(pagarBoleto, { codigo: code, contaId: account })).code, 400);
    assert.equal(db.accounts[0].saldo, 12.33);
    assert.equal(db.payments.length, 0);
  });
  it('should reject a repeat even after the first payment consumed the available funds', async t => {
    const db = mockDb(t, { balance: 12.34 });
    assert.equal((await invoke(pagarBoleto, { codigo: code, contaId: account })).code, 200);
    const res = await invoke(pagarBoleto, { codigo: code, contaId: account });
    assert.equal(res.code, 409);
    assert.match(res.body.erro, /simulado/i);
    assert.equal(db.accounts[0].saldo, 0);
    assert.equal(db.payments.length, 1);
    assert.equal(db.calls.filter(c => c.method === 'accountUpdate').length, 1);
  });
  it('should prevent duplicate simultaneous payments without a prior payment lookup', async t => {
    const db = mockDb(t);
    const results = await Promise.all([invoke(pagarBoleto, { codigo: code, contaId: account }), invoke(pagarBoleto, { codigo: code, contaId: account })]);
    assert.deepEqual(results.map(r => r.code).sort(), [200, 409]);
    assert.equal(db.accounts[0].saldo, 87.66);
    assert.equal(db.payments.length, 1);
    assert.equal(db.calls.some(c => c.method === 'paymentFind'), false);
  });
  it('should isolate idempotency between users paying the same code', async t => {
    const db = mockDb(t);
    db.accounts.push(new Conta({ _id: '222222222222222222222222', titular: 'Other', usuario: other, saldo: 100 }));
    const first = await invoke(pagarBoleto, { codigo: code, contaId: account });
    const second = await invoke(pagarBoleto, { codigo: code, contaId: '222222222222222222222222' }, other);
    assert.equal(first.code, 200);
    assert.equal(second.code, 200);
    assert.notEqual(first.body.pagamento._id, second.body.pagamento._id);
    assert.deepEqual(db.accounts.map(item => item.saldo), [87.66, 87.66]);
  });
  for (const [name, options] of [
    ['unsupported transactions', { unsupported: true }], ['insert failure', { failCreate: true }],
    ['unrelated duplicate index', { unrelatedDuplicate: true }], ['account write failure', { failUpdate: true }],
    ['conditional account conflict', { rejectUpdate: true }], ['commit failure', { commitError: true }],
  ]) {
    it(`should return a safe uncertain error on ${name} and never use a nontransactional fallback`, async t => {
      const db = mockDb(t, options);
      const res = await invoke(pagarBoleto, { codigo: code, contaId: account });
      assert.equal(res.code, 500);
      assert.deepEqual(res.body, { erro: uncertain });
      assert.equal(db.accounts[0].saldo, 100);
      assert.equal(db.payments.length, 0);
      assert.equal(db.transactions, 1);
    });
  }
});

describe('account balance updates', () => {
  function mockBalance(t, options = {}) {
    const stored = new Conta({ _id: account, titular: 'Test', usuario: options.owner || user, saldo: 100 });
    const find = t.mock.method(Conta, 'findOne', async filter => {
      if (options.findError) throw new Error('private database failure');
      return matches(stored, filter) ? new Conta(stored.toObject()) : null;
    });
    const update = t.mock.method(Conta, 'findOneAndUpdate', async (filter, changes, opts) => {
      if (options.updateError) throw new Error('private database failure');
      if (options.beforeUpdate) await options.beforeUpdate(stored);
      if (!matches(stored, filter)) return null;
      stored.set(changes.$set);
      return new Conta(stored.toObject());
    });
    const save = t.mock.method(Conta.prototype, 'save', async () => { throw new Error('unexpected save'); });
    return { stored, find, update, save };
  }

  async function accountRequest(handler, valor) {
    const res = response();
    await handler({ params: { id: account }, body: { valor } }, res);
    return res;
  }

  for (const [name, handler, valor, expected] of [
    ['withdrawal', atualizarSaldoSaque, 30, 70],
    ['deposit', atualizarSaldoDeposito, 30, 130],
    ['entire balance withdrawal', atualizarSaldoSaque, 100, 0],
    ['zero withdrawal', atualizarSaldoSaque, 0, 100],
    ['negative withdrawal', atualizarSaldoSaque, -10, 110],
    ['numeric string withdrawal', atualizarSaldoSaque, '10', 90],
    ['numeric string deposit', atualizarSaldoDeposito, '10', 10010],
  ]) {
    it(`should preserve existing behavior for ${name}`, async t => {
      const db = mockBalance(t);
      const res = await accountRequest(handler, valor);
      assert.equal(res.code, 200);
      assert.equal(db.stored.saldo, expected);
      assert.equal(res.body.conta.saldo, expected);
      assert.deepEqual(db.find.mock.calls[0].arguments, [{ _id: account, usuario: user }]);
      assert.deepEqual(db.update.mock.calls[0].arguments, [
        { _id: account, usuario: user, saldo: { $eq: 100 } },
        { $set: { saldo: expected } }, { new: true },
      ]);
      assert.equal(db.save.mock.callCount(), 0);
    });
  }

  for (const [name, handler, valor, mensagem] of [
    ['insufficient withdrawal', atualizarSaldoSaque, 101, 'Saldo insuficiente'],
    ['zero deposit', atualizarSaldoDeposito, 0, 'Valor deve ser maior que zero'],
    ['negative deposit', atualizarSaldoDeposito, -1, 'Valor deve ser maior que zero'],
  ]) {
    it(`should reject ${name} without writing`, async t => {
      const db = mockBalance(t);
      const res = await accountRequest(handler, valor);
      assert.equal(res.code, 400);
      assert.deepEqual(res.body, { mensagem });
      assert.equal(db.stored.saldo, 100);
      assert.equal(db.update.mock.callCount(), 0);
    });
  }

  for (const [name, handler] of [['withdrawal', atualizarSaldoSaque], ['deposit', atualizarSaldoDeposito]]) {
    it(`should reject ${name} for another user's account`, async t => {
      const db = mockBalance(t, { owner: other });
      const res = await accountRequest(handler, 10);
      assert.equal(res.code, 404);
      assert.equal(db.update.mock.callCount(), 0);
      assert.equal(db.stored.saldo, 100);
    });
    for (const failure of ['findError', 'updateError']) {
      it(`should return a generic error for ${name} on ${failure}`, async t => {
        const db = mockBalance(t, { [failure]: true });
        const res = await accountRequest(handler, 10);
        assert.equal(res.code, 500);
        assert.deepEqual(res.body, { mensagem: 'Erro ao atualizar saldo' });
        assert.equal(db.stored.saldo, 100);
      });
    }
    it(`should reject an invalid ${name} amount using document validation`, async t => {
      const db = mockBalance(t);
      const res = await accountRequest(handler, undefined);
      assert.equal(res.code, 500);
      assert.equal(db.update.mock.callCount(), 0);
      assert.equal(db.stored.saldo, 100);
    });
    it(`should preserve a debit committed before a stale ${name} update`, async t => {
      const db = mockBalance(t, { beforeUpdate: stored => { stored.saldo = 87.66; } });
      const res = await accountRequest(handler, 10);
      assert.equal(res.code, 409);
      assert.deepEqual(res.body, { mensagem: 'Saldo alterado durante a operação' });
      assert.equal(db.stored.saldo, 87.66);
      assert.equal(db.update.mock.callCount(), 1);
      assert.equal(db.save.mock.callCount(), 0);
    });
  }

  it('should prevent two withdrawals based on the same balance from overwriting each other', async t => {
    const db = mockBalance(t);
    const results = await Promise.all([
      accountRequest(atualizarSaldoSaque, 60), accountRequest(atualizarSaldoSaque, 60),
    ]);
    assert.deepEqual(results.map(res => res.code).sort(), [200, 409]);
    assert.equal(db.stored.saldo, 40);
  });
});

describe('account updates concurrent with simulated bank slip payments', () => {
  for (const [name, handler] of [['withdrawal', atualizarSaldoSaque], ['deposit', atualizarSaldoDeposito]]) {
    it(`should not overwrite a confirmed bank slip debit during ${name}`, async t => {
      const db = mockDb(t);
      let releaseUpdate;
      let updateReached;
      const gate = new Promise(resolve => { releaseUpdate = resolve; });
      const reached = new Promise(resolve => { updateReached = resolve; });
      Conta.findOne.mock.mockImplementation(filter => query(() => {
        const doc = db.accounts.find(item => matches(item, filter));
        return doc ? new Conta(doc.toObject()) : null;
      }));
      Conta.findOneAndUpdate.mock.mockImplementation((filter, update, opts) => query(async () => {
        if (!opts.session) {
          updateReached();
          await gate;
        }
        const doc = db.accounts.find(item => matches(item, filter));
        if (!doc) return null;
        doc.set(update.$set);
        return doc;
      }));
      const accountRes = response();
      const operation = handler({ params: { id: account }, body: { valor: 10 } }, accountRes);
      await reached;
      const paid = await invoke(pagarBoleto, { codigo: code, contaId: account });
      releaseUpdate();
      await operation;
      assert.equal(paid.code, 200);
      assert.equal(accountRes.code, 409);
      assert.equal(db.accounts[0].saldo, 87.66);
      assert.equal(db.payments.length, 1);
    });
  }
});

describe('simulated payment history', () => {
  it('should return only the authenticated user public payment fields', async t => {
    const db = mockDb(t);
    await invoke(pagarBoleto, { codigo: code, contaId: account });
    db.payments.push(new Pagamento({ _id: 'other-id', usuario: other, codigo: code, valorCentavos: 1234, empresa: 'private', conta: account, createdAt: new Date(timestamp) }));
    const res = await invoke(listarBoletos, { usuario: other });
    assert.equal(res.code, 200);
    assert.deepEqual(res.body, [{ _id: createHash('sha256').update(`${user}:${code}`).digest('hex'), codigo: code, valor: 12.34, empresa: 'Empresa fictícia - banco 001', conta: account, createdAt: timestamp, simulado: true }]);
    assert.deepEqual(db.calls.find(c => c.method === 'paymentFind').filter, { usuario: user });
    assert.equal(res.headers['Cache-Control'], 'no-store');
  });
  it('should return an empty list when the user has no payments', async t => {
    mockDb(t);
    const res = await invoke(listarBoletos, {}, other);
    assert.deepEqual(res.body, []);
  });
  it('should not leak details if history lookup fails', async t => {
    mockDb(t, { failList: true });
    const res = await invoke(listarBoletos, {});
    assert.equal(res.code, 500);
    assert.deepEqual(res.body, { erro: 'Não foi possível consultar o histórico de pagamentos' });
  });
});

function httpRequest(port, method, path, authorization, body) {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const headers = {};
  if (authorization) headers.authorization = authorization;
  if (payload !== undefined) headers['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers, agent: false }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); } catch (error) { reject(error); } });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(payload);
  });
}

describe('bank slip routes authentication', () => {
  it('should authorize all routes and reject missing, malformed and expired tokens without database access', async t => {
    const secret = 'synthetic-jwt-test-secret-'.repeat(2);
    const original = process.env.JWT_SECRET;
    process.env.JWT_SECRET = secret;
    t.after(() => { if (original === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = original; });
    const db = mockDb(t);
    const app = express();
    app.use(express.json());
    app.use('/boletos', router);
    const server = app.listen(0, '127.0.0.1');
    t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const port = server.address().port;
    const token = `Bearer ${jwt.sign({ id: user }, secret, { algorithm: 'HS256', expiresIn: '1h' })}`;
    const expired = `Bearer ${jwt.sign({ id: user }, secret, { algorithm: 'HS256', expiresIn: -1 })}`;
    const routes = [['POST', '/boletos/validar', { codigo: code }], ['POST', '/boletos/pagar', { codigo: code, contaId: account }], ['GET', '/boletos']];
    for (const [method, path, body] of routes) {
      for (const authorization of [undefined, 'Bearer malformed', expired]) {
        const result = await httpRequest(port, method, path, authorization, body);
        assert.equal(result.status, 401, `${method} ${path}`);
        assert.deepEqual(db.calls, []);
      }
    }
    const validated = await httpRequest(port, 'POST', '/boletos/validar', token, { codigo: code });
    const paid = await httpRequest(port, 'POST', '/boletos/pagar', token, { codigo: code, contaId: account });
    const history = await httpRequest(port, 'GET', '/boletos?usuario=' + other, token);
    assert.equal(validated.status, 200);
    assert.equal(validated.body.simulado, true);
    assert.equal(paid.status, 200);
    assert.deepEqual(history.body, [paid.body.pagamento]);
    assert.equal(db.accounts[0].saldo, 87.66);
  });
});
