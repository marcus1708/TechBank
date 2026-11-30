'use strict';

require('ts-node/register');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Conta = require('../src/models/Conta').default;
const Pagamento = require('../src/models/boleto.model').default;
const router = require('../src/routes/boleto.routes').default;

const secret = 'boleto-http-test-secret-'.repeat(3);
const ids = {
  userA: 'aaaaaaaaaaaaaaaaaaaaaaaa', userB: 'bbbbbbbbbbbbbbbbbbbbbbbb',
  accountA: '111111111111111111111111', accountB: '222222222222222222222222',
};

function barcode(cents, currency = '9') {
  const digits = `001${currency}0` + '1234' + String(cents).padStart(10, '0') + '1234567890123456789012345';
  assert.equal(digits.length, 44);
  let sum = 0;
  let weight = 2;
  for (const digit of (digits.slice(0, 4) + digits.slice(5)).split('').reverse()) {
    sum += Number(digit) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = sum % 11;
  const check = remainder === 0 || remainder === 1 || remainder === 10 ? 1 : 11 - remainder;
  return digits.slice(0, 4) + check + digits.slice(5);
}

const code = barcode(1234);
const authorization = (id = ids.userA, signingSecret = secret, options = {}) =>
  `Bearer ${jwt.sign({ id }, signingSecret, { algorithm: 'HS256', expiresIn: '1h', ...options })}`;

function matches(doc, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = doc[key];
    if (expected && typeof expected === 'object' && !(expected instanceof mongoose.Types.ObjectId)) {
      return Object.entries(expected).every(([operator, value]) => {
        if (operator === '$eq') return actual === value;
        if (operator === '$gte') return actual >= value;
        throw new Error(`Unsupported query operator: ${operator}`);
      });
    }
    return String(actual) === String(expected);
  });
}

function query(execute) {
  const run = () => Promise.resolve().then(execute);
  return {
    session() { return this; },
    sort() { return this; },
    then(resolve, reject) { return run().then(resolve, reject); },
  };
}

function mockDatabase(t, options = {}) {
  const state = {
    accounts: [
      new Conta({ _id: ids.accountA, usuario: ids.userA, titular: 'Alice', saldo: 100 }),
      new Conta({ _id: ids.accountB, usuario: ids.userB, titular: 'Bob', saldo: 200 }),
    ],
    payments: [], calls: [],
  };
  const previousBuffering = mongoose.get('bufferCommands');
  mongoose.set('bufferCommands', false);
  t.after(() => mongoose.set('bufferCommands', previousBuffering));
  const session = {};
  t.mock.method(Pagamento.db, 'transaction', async callback => {
    state.calls.push('transaction');
    const accounts = state.accounts.map(doc => new Conta(doc.toObject()));
    const payments = state.payments.map(doc => new Pagamento(doc.toObject()));
    try {
      const result = await callback(session);
      if (options.failCommit) throw new Error('private transaction failure');
      return result;
    } catch (error) {
      state.accounts.splice(0, state.accounts.length, ...accounts);
      state.payments.splice(0, state.payments.length, ...payments);
      throw error;
    }
  });
  t.mock.method(Conta, 'findOne', filter => {
    state.calls.push({ operation: 'accountFind', filter });
    return query(() => state.accounts.find(doc => matches(doc, filter)) || null);
  });
  t.mock.method(Conta, 'findOneAndUpdate', (filter, update, opts) => {
    state.calls.push({ operation: 'accountUpdate', filter, opts });
    assert.equal(opts.session, session);
    return query(() => {
      if (options.failUpdate) throw new Error('private account failure');
      const account = state.accounts.find(doc => matches(doc, filter));
      if (!account) return null;
      account.set(update.$set);
      return account;
    });
  });
  t.mock.method(Pagamento, 'create', async (values, opts) => {
    state.calls.push({ operation: 'paymentCreate', values, opts });
    assert.equal(opts.session, session);
    return values.map(value => {
      if (state.payments.some(doc => doc._id === value._id)) {
        const error = new Error('private duplicate key');
        error.code = 11000;
        error.keyPattern = { _id: 1 };
        throw error;
      }
      const doc = new Pagamento({ ...value, createdAt: new Date('2025-01-01T00:00:00.000Z') });
      state.payments.push(doc);
      return doc;
    });
  });
  t.mock.method(Pagamento, 'find', filter => {
    state.calls.push({ operation: 'paymentFind', filter });
    return query(() => {
      if (options.failList) throw new Error('private history failure');
      return state.payments.filter(doc => matches(doc, filter));
    });
  });
  return state;
}

async function setup(t, options = {}) {
  const original = process.env.JWT_SECRET;
  t.after(() => {
    if (original === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = original;
  });
  if (options.secret === null) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = options.secret === undefined ? secret : options.secret;
  const db = mockDatabase(t, options);
  const app = express();
  app.use(express.json());
  app.use('/boletos', router);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  return { port: server.address().port, db };
}

function request(port, method, path, { auth, body } = {}) {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const headers = {};
  if (auth !== undefined) headers.authorization = auth;
  if (data !== undefined) headers['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers, agent: false }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : undefined, headers: res.headers }); }
        catch (error) { reject(error); }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(data);
  });
}

const endpoints = [
  ['POST', '/boletos/validar', { codigo: code }],
  ['POST', '/boletos/pagar', { codigo: code, contaId: ids.accountA }],
  ['GET', '/boletos', undefined],
];

describe('boleto HTTP authentication', () => {
  for (const [method, path, body] of endpoints) {
    for (const [label, auth] of [
      ['missing', undefined], ['malformed', 'Bearer invalid'],
      ['invalid signature', authorization(ids.userA, 'wrong-secret-'.repeat(4))],
      ['expired', authorization(ids.userA, secret, { expiresIn: -1 })],
      ['invalid user id', authorization('invalid')],
    ]) {
      it(`should return 401 for ${label} token on ${method} ${path} without database access`, async t => {
        const { port, db } = await setup(t);
        const response = await request(port, method, path, { auth, body });
        assert.equal(response.status, 401);
        assert.deepEqual(db.calls, []);
      });
    }
    for (const [label, value] of [['missing', null], ['empty', ''], ['short', 'a'.repeat(31)]]) {
      it(`should return 503 for ${label} secret on ${method} ${path} without database access`, async t => {
        const { port, db } = await setup(t, { secret: value });
        const response = await request(port, method, path, { auth: authorization(), body });
        assert.equal(response.status, 503);
        assert.deepEqual(db.calls, []);
      });
    }
  }
});

describe('boleto HTTP validation', () => {
  for (const cents of [1, 1234, 9999999999]) {
    it(`should extract ${cents} cents from a synthetic 44-digit barcode`, async t => {
      const { port, db } = await setup(t);
      const codigo = barcode(cents);
      const response = await request(port, 'POST', '/boletos/validar', { auth: authorization(), body: { codigo } });
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, { codigo, valor: cents / 100, empresa: 'Empresa fictícia - banco 001', simulado: true });
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.deepEqual(db.calls, []);
    });
  }
  const badCheck = code.slice(0, 4) + (code[4] === '1' ? '2' : '1') + code.slice(5);
  for (const [label, codigo] of [
    ['missing', undefined], ['numeric', 1234], ['empty', ''], ['short', code.slice(1)],
    ['long', code + '0'], ['non-digit', 'x' + code.slice(1)], ['wrong currency', barcode(1234, '8')],
    ['incorrect check digit', badCheck], ['zero amount', barcode(0)],
  ]) {
    for (const path of ['/boletos/validar', '/boletos/pagar']) {
      it(`should reject ${label} barcode on ${path} without database access`, async t => {
        const { port, db } = await setup(t);
        const response = await request(port, 'POST', path, { auth: authorization(), body: { codigo, contaId: ids.accountA } });
        assert.equal(response.status, 400);
        assert.deepEqual(db.calls, []);
      });
    }
  }
  for (const path of ['/boletos/validar', '/boletos/pagar']) {
    for (const [field, value] of [['valor', 0.01], ['valor', null], ['empresa', 'Empresa forjada'], ['empresa', null]]) {
      it(`should reject supplied ${field} on ${path}`, async t => {
        const { port, db } = await setup(t);
        const response = await request(port, 'POST', path, {
          auth: authorization(), body: { codigo: code, contaId: ids.accountA, [field]: value },
        });
        assert.equal(response.status, 400);
        assert.deepEqual(db.calls, []);
      });
    }
  }
});

describe('boleto HTTP payments and isolation', () => {
  it('should debit the barcode amount and associate payment with the authenticated user despite forged usuario', async t => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/boletos/pagar', {
      auth: authorization(), body: { codigo: code, contaId: ids.accountA, usuario: ids.userB },
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.pagamento.valor, 12.34);
    assert.equal(response.body.pagamento.empresa, 'Empresa fictícia - banco 001');
    assert.equal(response.body.pagamento.conta, ids.accountA);
    assert.equal(response.body.pagamento.simulado, true);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.deepEqual(db.accounts.map(account => account.saldo), [87.66, 200]);
    assert.equal(db.payments.length, 1);
    assert.equal(String(db.payments[0].usuario), ids.userA);
    assert.equal(db.payments[0].valorCentavos, 1234);
  });

  it('should refuse another user account even when usuario is forged', async t => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/boletos/pagar', {
      auth: authorization(), body: { codigo: code, contaId: ids.accountB, usuario: ids.userB },
    });
    assert.equal(response.status, 404);
    assert.deepEqual(db.accounts.map(account => account.saldo), [100, 200]);
    assert.equal(db.payments.length, 0);
    assert.ok(!db.calls.some(call => call.operation === 'accountUpdate' || call.operation === 'paymentCreate'));
  });

  it('should reject insufficient funds and roll back the payment record', async t => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/boletos/pagar', {
      auth: authorization(), body: { codigo: barcode(10001), contaId: ids.accountA },
    });
    assert.equal(response.status, 400);
    assert.deepEqual(db.accounts.map(account => account.saldo), [100, 200]);
    assert.equal(db.payments.length, 0);
  });

  it('should prevent a duplicate payment and debit only once', async t => {
    const { port, db } = await setup(t);
    const payload = { auth: authorization(), body: { codigo: code, contaId: ids.accountA } };
    const first = await request(port, 'POST', '/boletos/pagar', payload);
    const second = await request(port, 'POST', '/boletos/pagar', payload);
    assert.equal(first.status, 200);
    assert.equal(second.status, 409);
    assert.deepEqual(db.accounts.map(account => account.saldo), [87.66, 200]);
    assert.equal(db.payments.length, 1);
  });

  it('should list only the authenticated user payments, ignoring a forged query user', async t => {
    const { port, db } = await setup(t);
    for (const [user, account] of [[ids.userA, ids.accountA], [ids.userB, ids.accountB]]) {
      const response = await request(port, 'POST', '/boletos/pagar', {
        auth: authorization(user), body: { codigo: code, contaId: account },
      });
      assert.equal(response.status, 200);
    }
    const response = await request(port, 'GET', `/boletos?usuario=${ids.userB}`, { auth: authorization() });
    assert.equal(response.status, 200);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].conta, ids.accountA);
    assert.equal(response.body[0]._id, db.payments[0]._id);
    assert.ok(!JSON.stringify(response.body).includes(ids.accountB));
    assert.ok(!JSON.stringify(response.body).includes(db.payments[1]._id));
    assert.deepEqual(db.calls.filter(call => call.operation === 'paymentFind').map(call => call.filter), [{ usuario: ids.userA }]);
  });

  for (const option of ['failUpdate', 'failCommit']) {
    it(`should return a generic 500 and roll back on ${option}`, async t => {
      const { port, db } = await setup(t, { [option]: true });
      const response = await request(port, 'POST', '/boletos/pagar', {
        auth: authorization(), body: { codigo: code, contaId: ids.accountA },
      });
      assert.equal(response.status, 500);
      assert.doesNotMatch(JSON.stringify(response.body), /private/);
      assert.deepEqual(db.accounts.map(account => account.saldo), [100, 200]);
      assert.equal(db.payments.length, 0);
    });
  }

  it('should return a generic 500 when the history query fails', async t => {
    const { port } = await setup(t, { failList: true });
    const response = await request(port, 'GET', '/boletos', { auth: authorization() });
    assert.equal(response.status, 500);
    assert.doesNotMatch(JSON.stringify(response.body), /private/);
  });
});
