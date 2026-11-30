'use strict';

require('ts-node/register');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Conta = require('../src/models/Conta').default;
const Poupanca = require('../src/models/poupanca.model').default;
const Movimentacao = require('../src/models/movimentacaoPoupanca.model').default;
const router = require('../src/routes/poupanca.routes').default;

const secret = 'cofrinho-test-secret-'.repeat(3);
const ids = {
  userA: 'aaaaaaaaaaaaaaaaaaaaaaaa', userB: 'bbbbbbbbbbbbbbbbbbbbbbbb',
  accountA: '111111111111111111111111', accountB: '222222222222222222222222',
  movementA: '555555555555555555555555', movementB: '666666666666666666666666',
};

function auth(id = ids.userA, signingSecret = secret, options = {}) {
  return `Bearer ${jwt.sign({ id }, signingSecret, { algorithm: 'HS256', expiresIn: '1h', ...options })}`;
}

function matches(doc, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = doc[key];
    if (expected && typeof expected === 'object' && !(expected instanceof mongoose.Types.ObjectId)) {
      return Object.entries(expected).every(([op, value]) => {
        if (op === '$eq') return String(actual) === String(value);
        if (op === '$gte') return actual >= value;
        throw new Error(`Unsupported query operator: ${op}`);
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
    catch(reject) { return run().catch(reject); },
  };
}

function mockModels(t) {
  const state = {
    accounts: [
      new Conta({ _id: ids.accountA, usuario: ids.userA, titular: 'Alice', saldo: 100 }),
      new Conta({ _id: ids.accountB, usuario: ids.userB, titular: 'Bob', saldo: 200 }),
    ],
    savings: [
      new Poupanca({ _id: ids.userA, usuario: ids.userA, saldoCentavos: 2500 }),
      new Poupanca({ _id: ids.userB, usuario: ids.userB, saldoCentavos: 4000 }),
    ],
    movements: [
      new Movimentacao({ _id: ids.movementA, usuario: ids.userA, conta: ids.accountA, tipo: 'guardar', valorCentavos: 2500, createdAt: new Date('2024-01-01T00:00:00Z') }),
      new Movimentacao({ _id: ids.movementB, usuario: ids.userB, conta: ids.accountB, tipo: 'guardar', valorCentavos: 4000, createdAt: new Date('2024-01-02T00:00:00Z') }),
    ],
    calls: [], writes: [],
  };
  const collections = [[Conta, state.accounts], [Poupanca, state.savings], [Movimentacao, state.movements]];
  const previousBuffering = mongoose.get('bufferCommands');
  mongoose.set('bufferCommands', false);
  t.after(() => mongoose.set('bufferCommands', previousBuffering));
  t.mock.method(Poupanca.db, 'transaction', async (callback) => {
    state.calls.push({ model: Poupanca.modelName, method: 'transaction' });
    const snapshot = collections.map(([Model, docs]) => docs.map(doc => new Model(doc.toObject())));
    const writeCount = state.writes.length;
    try { return await callback({}); }
    catch (error) {
      collections.forEach(([, docs], index) => docs.splice(0, docs.length, ...snapshot[index]));
      state.writes.length = writeCount;
      throw error;
    }
  });
  for (const [Model, docs] of collections) {
    const mock = (name, fn) => t.mock.method(Model, name, (...args) => {
      state.calls.push({ model: Model.modelName, method: name, args });
      return fn(...args);
    });
    mock('findOne', (filter = {}) => query(() => docs.find(doc => matches(doc, filter)) || null));
    mock('find', (filter = {}) => query(() => docs.filter(doc => matches(doc, filter))));
    mock('findOneAndUpdate', (filter, update) => query(() => {
      const doc = docs.find(item => matches(item, filter));
      if (!doc) return null;
      doc.set(update.$set);
      state.writes.push({ model: Model.modelName, id: String(doc._id) });
      return doc;
    }));
    mock('create', async (values) => {
      const multiple = Array.isArray(values);
      const created = (multiple ? values : [values]).map(value => {
        const doc = new Model(value);
        docs.push(doc);
        state.writes.push({ model: Model.modelName, id: String(doc._id) });
        return doc;
      });
      return multiple ? created : created[0];
    });
    t.mock.method(Model.prototype, 'save', async () => { throw new Error('Unexpected save'); });
  }
  return state;
}

async function setup(t, secretValue = secret) {
  const original = process.env.JWT_SECRET;
  if (secretValue === null) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = secretValue;
  t.after(() => {
    if (original === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = original;
  });
  const db = mockModels(t);
  const app = express();
  app.use(express.json());
  app.use('/poupanca', router);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  return { port: server.address().port, db };
}

function request(port, method, path, { authorization, body } = {}) {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const headers = {};
  if (authorization !== undefined) headers.authorization = authorization;
  if (data !== undefined) headers['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers, agent: false }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : undefined }); }
        catch (error) { reject(error); }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(data);
  });
}

const endpoints = [
  ['GET', '/poupanca'],
  ['POST', '/poupanca/guardar', { contaId: ids.accountA, valor: 10 }],
  ['POST', '/poupanca/resgatar', { contaId: ids.accountA, valor: 10 }],
];

describe('savings HTTP authentication', () => {
  for (const [method, path, body] of endpoints) {
    for (const [name, authorization] of [
      ['missing token', undefined], ['malformed token', 'Bearer invalid'],
      ['invalid signature', auth(ids.userA, 'wrong-secret-'.repeat(4))],
      ['expired token', auth(ids.userA, secret, { expiresIn: -1 })],
      ['invalid user id', auth('invalid')],
    ]) {
      it(`should return 401 for ${name} on ${method} ${path} without model access`, async (t) => {
        const { port, db } = await setup(t);
        const response = await request(port, method, path, { authorization, body });
        assert.equal(response.status, 401);
        assert.deepEqual(db.calls, []);
        assert.deepEqual(db.writes, []);
      });
    }
    for (const [name, value] of [['missing', null], ['empty', ''], ['short', 'a'.repeat(31)]]) {
      it(`should return 503 for ${name} secret on ${method} ${path} without model access`, async (t) => {
        const { port, db } = await setup(t, value);
        const response = await request(port, method, path, { authorization: auth(), body });
        assert.equal(response.status, 503);
        assert.deepEqual(db.calls, []);
        assert.deepEqual(db.writes, []);
      });
    }
  }
});

describe('savings HTTP isolation', () => {
  it('should return only each authenticated user balance and movements for alternating tokens', async (t) => {
    const { port, db } = await setup(t);
    for (const [user, balance, movement, account, forbidden] of [
      [ids.userA, 25, ids.movementA, ids.accountA, ids.movementB],
      [ids.userB, 40, ids.movementB, ids.accountB, ids.movementA],
      [ids.userA, 25, ids.movementA, ids.accountA, ids.movementB],
    ]) {
      const response = await request(port, 'GET', `/poupanca?usuario=${ids.userB}`, { authorization: auth(user) });
      assert.equal(response.status, 200);
      assert.equal(response.body.saldo, balance);
      assert.equal(response.body.movimentacoes.length, 1);
      assert.equal(response.body.movimentacoes[0]._id, movement);
      assert.equal(response.body.movimentacoes[0].conta, account);
      assert.ok(!JSON.stringify(response.body).includes(forbidden));
    }
    assert.deepEqual(db.writes, []);
  });

  it('should return zero balance and an empty statement for a user without savings', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'GET', '/poupanca', { authorization: auth('dddddddddddddddddddddddd') });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { saldo: 0, movimentacoes: [] });
    assert.deepEqual(db.writes, []);
  });

  for (const action of ['guardar', 'resgatar']) {
    for (const [user, account, ownIndex, otherIndex] of [
      [ids.userA, ids.accountA, 0, 1], [ids.userB, ids.accountB, 1, 0],
    ]) {
      it(`should ${action} one cent for the authenticated user ${user}`, async (t) => {
        const { port, db } = await setup(t);
        const beforeAccount = db.accounts[ownIndex].saldo;
        const beforeSavings = db.savings[ownIndex].saldoCentavos;
        const other = JSON.stringify([db.accounts[otherIndex], db.savings[otherIndex], db.movements[otherIndex]]);
        const response = await request(port, 'POST', `/poupanca/${action}`, {
          authorization: auth(user), body: { contaId: account, valor: 0.01 },
        });
        assert.equal(response.status, 200);
        assert.equal(db.accounts[ownIndex].saldo, beforeAccount + (action === 'guardar' ? -0.01 : 0.01));
        assert.equal(db.savings[ownIndex].saldoCentavos, beforeSavings + (action === 'guardar' ? 1 : -1));
        assert.equal(String(db.movements[2].usuario), user);
        assert.equal(String(db.movements[2].conta), account);
        assert.equal(db.movements[2].valorCentavos, 1);
        assert.equal(db.movements[2].tipo, action);
        assert.equal(JSON.stringify([db.accounts[otherIndex], db.savings[otherIndex], db.movements[otherIndex]]), other);
      });
    }

    it(`should reject another user's account when trying to ${action}`, async (t) => {
      const { port, db } = await setup(t);
      const before = JSON.stringify([db.accounts, db.savings, db.movements]);
      const response = await request(port, 'POST', `/poupanca/${action}`, {
        authorization: auth(ids.userA), body: { contaId: ids.accountB, valor: 10 },
      });
      assert.equal(response.status, 404);
      assert.deepEqual(db.writes, []);
      assert.equal(JSON.stringify([db.accounts, db.savings, db.movements]), before);
    });

    it(`should not let a forged body usuario affect ${action} ownership`, async (t) => {
      const { port, db } = await setup(t);
      const response = await request(port, 'POST', `/poupanca/${action}`, {
        authorization: auth(ids.userA), body: { contaId: ids.accountA, valor: 10, usuario: ids.userB },
      });
      if (response.status >= 400 && response.status < 500) {
        assert.deepEqual(db.writes, []);
        return;
      }
      assert.equal(response.status, 200);
      assert.equal(db.accounts[0].saldo, action === 'guardar' ? 90 : 110);
      assert.equal(db.accounts[1].saldo, 200);
      assert.equal(db.savings[0].saldoCentavos, action === 'guardar' ? 3500 : 1500);
      assert.equal(db.savings[1].saldoCentavos, 4000);
      assert.equal(db.movements.length, 3);
      assert.equal(String(db.movements[2].usuario), ids.userA);
      assert.equal(String(db.movements[2].conta), ids.accountA);
    });

    it(`should reject another user's account even with forged usuario during ${action}`, async (t) => {
      const { port, db } = await setup(t);
      const response = await request(port, 'POST', `/poupanca/${action}`, {
        authorization: auth(ids.userA), body: { contaId: ids.accountB, valor: 10, usuario: ids.userB },
      });
      assert.ok(response.status >= 400 && response.status < 500);
      assert.deepEqual(db.writes, []);
      assert.deepEqual(db.accounts.map(item => item.saldo), [100, 200]);
    });
  }
});

describe('savings HTTP amount validation', () => {
  for (const action of ['guardar', 'resgatar']) {
    for (const [label, value] of [
      ['negative', -1], ['zero', 0], ['fractional cent', 0.001], ['string', '10'],
      ['null', null], ['missing', undefined], ['over the limit', 10000000001],
    ]) {
      it(`should reject ${label} amount for ${action} without model access`, async (t) => {
        const { port, db } = await setup(t);
        const response = await request(port, 'POST', `/poupanca/${action}`, {
          authorization: auth(), body: { contaId: ids.accountA, valor: value },
        });
        assert.equal(response.status, 400);
        assert.deepEqual(db.calls, []);
        assert.deepEqual(db.writes, []);
      });
    }

    it(`should reject insufficient funds for ${action} without writes`, async (t) => {
      const { port, db } = await setup(t);
      const response = await request(port, 'POST', `/poupanca/${action}`, {
        authorization: auth(), body: { contaId: ids.accountA, valor: action === 'guardar' ? 100.01 : 25.01 },
      });
      assert.equal(response.status, 400);
      assert.deepEqual(db.writes, []);
      assert.deepEqual(db.accounts.map(item => item.saldo), [100, 200]);
      assert.deepEqual(db.savings.map(item => item.saldoCentavos), [2500, 4000]);
    });
  }
});
