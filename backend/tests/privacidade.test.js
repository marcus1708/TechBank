'use strict';

require('ts-node/register');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../src/models/User').default;
const Conta = require('../src/models/Conta').default;
const Cartao = require('../src/models/cartaoVirtual.model').default;
const Fatura = require('../src/models/fatura.model').default;
const Pix = require('../src/models/Pix').default;
const userRouter = require('../src/routes/user.routes').default;
const contaRouter = require('../src/routes/conta.routes').default;
const cartaoRouter = require('../src/routes/cartaoVirtual.routes').default;
const faturaRouter = require('../src/routes/fatura.routes').default;
const pixRouter = require('../src/routes/pix.routes').default;

const secret = 'privacy-test-secret-'.repeat(3);
const ids = {
  userA: 'aaaaaaaaaaaaaaaaaaaaaaaa', userB: 'bbbbbbbbbbbbbbbbbbbbbbbb',
  accountA: '111111111111111111111111', accountB: '222222222222222222222222',
  legacyAccount: '333333333333333333333333',
  cardA: '444444444444444444444444', cardB: '555555555555555555555555',
  legacyCard: '666666666666666666666666',
  invoiceA: '777777777777777777777777', invoiceB: '888888888888888888888888',
};
const passwordA = 'private-password-A';
const passwordB = 'private-password-B';
const cardNumberA = '4111111111111111';
const cardNumberB = '4222222222222222';

function seed() {
  return {
    users: [
      new User({ _id: ids.userA, nome: 'Alice', email: 'alice@example.invalid', profissao: 'Tester', idade: 30, senha: passwordA }),
      new User({ _id: ids.userB, nome: 'Bob', email: 'bob@example.invalid', profissao: 'Tester', idade: 40, senha: passwordB }),
    ],
    accounts: [
      new Conta({ _id: ids.accountA, titular: 'Alice', usuario: ids.userA, saldo: 100 }),
      new Conta({ _id: ids.accountB, titular: 'Bob', usuario: ids.userB, saldo: 200 }),
      new Conta({ _id: ids.legacyAccount, titular: 'Legado', saldo: 300 }),
    ],
    cards: [
      new Cartao({ _id: ids.cardA, usuario: ids.userA, numero: cardNumberA, cvv: '111', validade: '12/30', limite: 1000 }),
      new Cartao({ _id: ids.cardB, usuario: ids.userB, numero: cardNumberB, cvv: '222', validade: '12/30', limite: 2000 }),
      new Cartao({ _id: ids.legacyCard, numero: '4333333333333333', cvv: '333', validade: '12/30', limite: 3000 }),
    ],
    invoices: [
      new Fatura({ _id: ids.invoiceA, cartao: ids.cardA, descricao: 'Compra Alice', valor: 10, paga: false }),
      new Fatura({ _id: ids.invoiceB, cartao: ids.cardB, descricao: 'Compra Bob', valor: 20, paga: false }),
    ],
    pix: [],
  };
}

function equal(actual, expected) {
  if (actual == null || expected == null) return actual == null && expected == null;
  if (typeof actual === 'object' && !(actual instanceof mongoose.Types.ObjectId)) {
    if (actual._id !== undefined) actual = actual._id;
  }
  if (typeof expected === 'object' && !(expected instanceof mongoose.Types.ObjectId)) {
    if (expected._id !== undefined) expected = expected._id;
  }
  return String(actual) === String(expected);
}

function matches(doc, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') return expected.some((part) => matches(doc, part));
    if (key === '$and') return expected.every((part) => matches(doc, part));
    if (key.startsWith('$')) throw new Error(`Unsupported query operator: ${key}`);
    const actual = doc[key];
    if (expected && typeof expected === 'object' && !(expected instanceof mongoose.Types.ObjectId)) {
      const operators = Object.keys(expected).filter((name) => name.startsWith('$'));
      if (operators.length) return operators.every((op) => {
        if (op === '$eq') return equal(actual, expected[op]);
        if (op === '$ne') return !equal(actual, expected[op]);
        if (op === '$in') return expected[op].some((value) => equal(actual, value));
        if (op === '$gte') return actual >= expected[op];
        throw new Error(`Unsupported query operator: ${op}`);
      });
    }
    return equal(actual, expected);
  });
}

function query(execute) {
  let projection;
  let max;
  const applyProjection = (doc) => {
    if (!doc || !projection) return doc;
    const fields = typeof projection === 'string'
      ? Object.fromEntries(projection.split(/\s+/).filter(Boolean).map((field) => [field.replace(/^-/, ''), field.startsWith('-') ? 0 : 1]))
      : projection;
    const copy = doc.toObject ? doc.toObject() : { ...doc };
    const includes = Object.entries(fields).filter(([key, value]) => value && key !== '_id').map(([key]) => key);
    for (const key of Object.keys(copy)) {
      if (fields[key] === 0 || (includes.length && key !== '_id' && !includes.includes(key))) delete copy[key];
    }
    return copy;
  };
  const run = () => Promise.resolve().then(execute).then((value) => {
    if (Array.isArray(value)) return value.slice(0, max).map(applyProjection);
    return applyProjection(value);
  });
  return {
    select(value) { projection = value; return this; },
    session() { return this; },
    lean() { return this; },
    limit(value) { max = value; return this; },
    sort() { return this; },
    exec: run,
    then(resolve, reject) { return run().then(resolve, reject); },
    catch(reject) { return run().catch(reject); },
  };
}

function mockModels(t) {
  const state = seed();
  const calls = [];
  const writes = [];
  const collections = [[User, state.users], [Conta, state.accounts], [Cartao, state.cards], [Fatura, state.invoices], [Pix, state.pix]];
  let pendingTransaction = Promise.resolve();
  t.mock.method(Fatura.db, 'transaction', async (callback) => {
    const previous = pendingTransaction;
    let release;
    pendingTransaction = new Promise(resolve => { release = resolve; });
    await previous;
    const snapshot = collections.map(([Model, docs]) => docs.map(doc => new Model(doc.toObject())));
    const writeCount = writes.length;
    try {
      return await callback({});
    } catch (error) {
      collections.forEach(([, docs], index) => docs.splice(0, docs.length, ...snapshot[index]));
      writes.length = writeCount;
      throw error;
    } finally {
      release();
    }
  });
  const previousBuffering = mongoose.get('bufferCommands');
  mongoose.set('bufferCommands', false);
  t.after(() => mongoose.set('bufferCommands', previousBuffering));
  for (const [Model, docs] of collections) {
    const record = (method, args) => calls.push({ model: Model.modelName, method, args });
    const asFilter = (id) => ({ _id: id });
    const find = (filter) => docs.find((doc) => matches(doc, filter));
    const applyUpdate = (doc, update) => {
      const values = update.$set || (update.$inc ? {} : update);
      for (const [key, value] of Object.entries(values)) doc.set(key, value);
      for (const [key, value] of Object.entries(update.$inc || {})) doc.set(key, doc[key] + value);
    };
    const method = (name, implementation) => t.mock.method(Model, name, (...args) => {
      record(name, args);
      return implementation(...args);
    });
    method('find', (filter = {}) => query(() => docs.filter((doc) => matches(doc, filter))));
    method('findOne', (filter = {}) => query(() => find(filter) || null));
    method('findById', (id) => query(() => find(asFilter(id)) || null));
    const update = (filter, changes, options = {}) => query(() => {
      const doc = find(filter);
      if (!doc) return null;
      const before = new Model(doc.toObject());
      writes.push({ model: Model.modelName, method: 'update', id: String(doc._id) });
      applyUpdate(doc, changes);
      return options.new || options.returnDocument === 'after' ? doc : before;
    });
    method('findOneAndUpdate', update);
    method('findByIdAndUpdate', (id, changes, options) => update(asFilter(id), changes, options));
    const remove = (filter) => query(() => {
      const index = docs.findIndex((doc) => matches(doc, filter));
      if (index < 0) return null;
      const [doc] = docs.splice(index, 1);
      writes.push({ model: Model.modelName, method: 'delete', id: String(doc._id) });
      return doc;
    });
    method('findOneAndDelete', remove);
    method('findByIdAndDelete', (id) => remove(asFilter(id)));
    method('deleteOne', (filter) => query(async () => {
      const doc = await remove(filter);
      return { acknowledged: true, deletedCount: doc ? 1 : 0 };
    }));
    method('updateOne', (filter, changes) => query(() => {
      const doc = find(filter);
      if (!doc) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
      writes.push({ model: Model.modelName, method: 'update', id: String(doc._id) });
      applyUpdate(doc, changes);
      return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
    }));
    method('updateMany', (filter, changes) => query(() => {
      const found = docs.filter((doc) => matches(doc, filter));
      for (const doc of found) {
        writes.push({ model: Model.modelName, method: 'update', id: String(doc._id) });
        applyUpdate(doc, changes);
      }
      return { acknowledged: true, matchedCount: found.length, modifiedCount: found.length };
    }));
    method('create', async (values) => {
      const doc = new Model(values);
      docs.push(doc);
      writes.push({ model: Model.modelName, method: 'create', id: String(doc._id) });
      return doc;
    });
    t.mock.method(Model.prototype, 'save', async function () {
      if (!docs.some((doc) => equal(doc._id, this._id))) docs.push(this);
      writes.push({ model: Model.modelName, method: 'save', id: String(this._id) });
      return this;
    });
  }
  return { ...state, calls, writes };
}

function auth(id = ids.userA, signingSecret = secret, options = {}) {
  return `Bearer ${jwt.sign({ id }, signingSecret, { algorithm: 'HS256', expiresIn: '1h', ...options })}`;
}

async function setup(t, { pixSentinel = false } = {}) {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = secret;
  t.after(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });
  const db = mockModels(t);
  const app = express();
  app.use(express.json());
  app.use('/users', userRouter);
  app.use('/', contaRouter);
  app.use('/cartoes', cartaoRouter);
  app.use('/cartoes', faturaRouter);
  if (pixSentinel) app.use('/pix', (_req, res) => res.status(209).json({ reached: 'pix' }));
  else app.use('/pix', pixRouter);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  return { port: server.address().port, db };
}

function request(port, method, path, { authorization, body } = {}) {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const headers = {};
  if (authorization !== undefined) headers.authorization = authorization;
  if (data !== undefined) headers['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers, agent: false }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { raw += chunk; });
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

function assertAbsent(body, values) {
  const serialized = JSON.stringify(body);
  for (const value of values) assert.ok(!serialized.includes(value), `response leaked ${value}`);
  assert.doesNotMatch(serialized, /"senha"\s*:/i);
}

const protectedEndpoints = [
  ['GET', '/users'], ['GET', `/users/${ids.userA}`], ['PUT', `/users/${ids.userA}`],
  ['PATCH', `/users/${ids.userA}`], ['DELETE', `/users/${ids.userA}`],
  ['POST', '/bill'], ['GET', '/bill'], ['GET', `/bill/${ids.accountA}`],
  ['GET', `/${ids.accountA}/saldo`], ['PUT', `/bill/saque/${ids.accountA}`],
  ['PATCH', `/bill/deposito/${ids.accountA}`], ['DELETE', `/bill/${ids.accountA}`],
  ['POST', '/cartoes'], ['GET', '/cartoes'], ['GET', `/cartoes/${ids.cardA}/limite`],
  ['PATCH', `/cartoes/${ids.cardA}/bloquear`], ['PATCH', `/cartoes/${ids.cardA}/desbloquear`],
  ['PATCH', `/cartoes/${ids.cardA}/limite`], ['DELETE', `/cartoes/${ids.cardA}`],
  ['POST', `/cartoes/${ids.cardA}/compras`], ['GET', `/cartoes/${ids.cardA}/fatura`],
  ['PATCH', `/cartoes/${ids.cardA}/pagar-fatura`],
];

describe('privacy authentication', () => {
  for (const [name, authorization] of [
    ['missing JWT', undefined],
    ['invalid signature', auth(ids.userA, 'incorrect-test-secret-'.repeat(3))],
    ['expired JWT', auth(ids.userA, secret, { expiresIn: -1 })],
    ['invalid user id', auth('not-an-object-id')],
  ]) {
    it(`should reject ${name} on every protected endpoint without model access`, async (t) => {
      const { port, db } = await setup(t);
      for (const [method, path] of protectedEndpoints) {
        let response;
        try {
          response = await request(port, method, path, { authorization, body: method === 'GET' ? undefined : {} });
        } catch (error) {
          throw new Error(`${method} ${path}: ${error.message}`);
        }
        assert.equal(response.status, 401, `${method} ${path}`);
      }
      assert.deepEqual(db.calls, []);
      assert.deepEqual(db.writes, []);
    });
  }

  it('should leave registration and login public and omit passwords from their responses', async (t) => {
    const { port } = await setup(t);
    const register = await request(port, 'POST', '/users', { body: {
      nome: 'Carol', email: 'carol@example.invalid', profissao: 'Tester', idade: 25, senha: 'private-password-C',
    } });
    const login = await request(port, 'POST', '/users/login', { body: { email: 'alice@example.invalid', senha: passwordA } });
    assert.equal(register.status, 201);
    assert.equal(login.status, 200);
    assert.equal(jwt.verify(login.body.token, secret).id, ids.userA);
    assertAbsent(register.body, ['private-password-C']);
    assertAbsent(login.body, [passwordA]);
  });

  it('should not intercept an unrelated Pix path in the account router', async (t) => {
    const { port, db } = await setup(t, { pixSentinel: true });
    const response = await request(port, 'POST', '/pix', { body: {} });
    assert.equal(response.status, 209);
    assert.deepEqual(response.body, { reached: 'pix' });
    assert.deepEqual(db.calls, []);
  });

  it('should reach the actual Pix router after the account router', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'GET', `/pix/extrato/${ids.userA}`, { authorization: auth() });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { enviados: [], recebidos: [] });
    assert.equal(db.calls.filter((call) => call.model === Pix.modelName && call.method === 'find').length, 2);
  });
});

describe('privacy of users, accounts and cards', () => {
  it('should expose only the other user name and identifier in the Pix directory', async (t) => {
    const { port } = await setup(t);
    const alice = await request(port, 'GET', '/pix/destinatarios', { authorization: auth(ids.userA) });
    const bob = await request(port, 'GET', '/pix/destinatarios', { authorization: auth(ids.userB) });
    assert.equal(alice.status, 200);
    assert.deepEqual(alice.body, [{ _id: ids.userB, nome: 'Bob' }]);
    assert.equal(bob.status, 200);
    assert.deepEqual(bob.body, [{ _id: ids.userA, nome: 'Alice' }]);
    assert.equal(alice.body[0].email, undefined);
    assert.equal(alice.body[0].senha, undefined);
  });
  for (const [path, first, second, forbiddenA, forbiddenB] of [
    ['/users', ids.userA, ids.userB, [ids.userB, passwordA, passwordB], [ids.userA, passwordA, passwordB]],
    ['/bill', ids.accountA, ids.accountB, [ids.accountB, ids.legacyAccount, 'Bob', 'Legado'], [ids.accountA, ids.legacyAccount, 'Alice', 'Legado']],
    ['/cartoes', ids.cardA, ids.cardB, [ids.cardB, ids.legacyCard, cardNumberB, '4333333333333333'], [ids.cardA, ids.legacyCard, cardNumberA, '4333333333333333']],
  ]) {
    it(`should return only the current user's records for alternating tokens on ${path}`, async (t) => {
      const { port } = await setup(t);
      for (const [id, expected, forbidden] of [[ids.userA, first, forbiddenA], [ids.userB, second, forbiddenB], [ids.userA, first, forbiddenA]]) {
        const response = await request(port, 'GET', path, { authorization: auth(id) });
        assert.equal(response.status, 200);
        assert.ok(Array.isArray(response.body), `${path} must return an array`);
        assert.equal(response.body.length, 1);
        assert.ok(JSON.stringify(response.body).includes(expected));
        assertAbsent(response.body, forbidden);
      }
    });
  }

  it('should return the current user by id without exposing the password', async (t) => {
    const { port } = await setup(t);
    for (const [user, password] of [[ids.userA, passwordA], [ids.userB, passwordB]]) {
      const response = await request(port, 'GET', `/users/${user}`, { authorization: auth(user) });
      assert.equal(response.status, 200);
      assert.ok(JSON.stringify(response.body).includes(user));
      assertAbsent(response.body, [password, passwordA, passwordB]);
    }
  });

  it('should return empty lists when the authenticated user owns no resources', async (t) => {
    const { port } = await setup(t);
    for (const path of ['/users', '/bill', '/cartoes']) {
      const response = await request(port, 'GET', path, { authorization: auth('999999999999999999999999') });
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, []);
    }
  });

  it('should allow reading the current user account and balance', async (t) => {
    const { port, db } = await setup(t);
    for (const [path, expected] of [[`/bill/${ids.accountA}`, ids.accountA], [`/${ids.accountA}/saldo`, 100]]) {
      const response = await request(port, 'GET', path, { authorization: auth() });
      assert.equal(response.status, 200);
      assert.ok(JSON.stringify(response.body).includes(String(expected)));
      assertAbsent(response.body, [ids.accountB, 'Bob']);
    }
    assert.deepEqual(db.writes, []);
  });

  for (const [method, path, body] of [
    ['PUT', `/bill/saque/${ids.accountA}`, { valor: 1 }],
    ['PATCH', `/bill/deposito/${ids.accountA}`, { valor: 1 }],
    ['DELETE', `/bill/${ids.accountA}`],
    ['PATCH', `/cartoes/${ids.cardA}/bloquear`], ['PATCH', `/cartoes/${ids.cardA}/desbloquear`],
    ['PATCH', `/cartoes/${ids.cardA}/limite`, { limite: 5000 }], ['DELETE', `/cartoes/${ids.cardA}`],
  ]) {
    it(`should allow ${method} ${path} on an owned resource without changing the other user's resource`, async (t) => {
      const { port, db } = await setup(t);
      const otherAccount = JSON.stringify(db.accounts.find((account) => String(account._id) === ids.accountB));
      const otherCard = JSON.stringify(db.cards.find((card) => String(card._id) === ids.cardB));
      if (path.startsWith('/bill/saque/') || path.startsWith('/bill/deposito/')) {
        Conta.findOne.mock.mockImplementation((filter) => query(() => {
          const account = db.accounts.find((item) => matches(item, filter));
          return account ? new Conta(account.toObject()) : null;
        }));
      }
      const response = await request(port, method, path, { authorization: auth(), body });
      assert.equal(response.status, 200);
      assert.ok(db.writes.length > 0);
      assert.equal(JSON.stringify(db.accounts.find((account) => String(account._id) === ids.accountB)), otherAccount);
      assert.equal(JSON.stringify(db.cards.find((card) => String(card._id) === ids.cardB)), otherCard);
    });
  }

  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    it(`should allow ${method} on the current user without changing another user`, async (t) => {
      const { port, db } = await setup(t);
      const before = JSON.stringify(db.users.find((user) => String(user._id) === ids.userB));
      const response = await request(port, method, `/users/${ids.userA}`, {
        authorization: auth(), body: method === 'DELETE' ? undefined : { profissao: 'Developer' },
      });
      assert.equal(response.status, 200);
      assert.ok(db.writes.length > 0);
      assert.equal(JSON.stringify(db.users.find((user) => String(user._id) === ids.userB)), before);
      assertAbsent(response.body, [passwordA, passwordB]);
    });
  }

  it('should create an account for the authenticated holder', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/bill', { authorization: auth(), body: { titular: 'Alice', saldo: 1 } });
    assert.equal(response.status, 201);
    const created = db.accounts.find((account) => String(account._id) === response.body.id);
    assert.ok(created);
    assert.equal(String(created.usuario), ids.userA);
  });

  it('should create a card for the authenticated user when no user is supplied', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/cartoes', { authorization: auth(), body: { limite: 100 } });
    assert.equal(response.status, 201);
    assert.equal(db.cards.length, 4);
    assert.equal(String(db.cards[3].usuario), ids.userA);
    const expected = db.cards[3].toObject();
    delete expected.cvv;
    expected.numero = `•••• •••• •••• ${expected.numero.slice(-4)}`;
    assert.deepEqual(response.body, JSON.parse(JSON.stringify({ ...expected, mensagem: 'Cartão virtual criado com sucesso' })));
  });

  it('should return public card fields and action messages when blocking and unblocking', async (t) => {
    const { port, db } = await setup(t);
    for (const [action, blocked, mensagem] of [
      ['bloquear', true, 'Cartão bloqueado com sucesso'],
      ['desbloquear', false, 'Cartão desbloqueado com sucesso'],
    ]) {
      const response = await request(port, 'PATCH', `/cartoes/${ids.cardA}/${action}`, { authorization: auth() });
      const expected = db.cards[0].toObject();
      delete expected.cvv;
      expected.numero = `•••• •••• •••• ${expected.numero.slice(-4)}`;
      assert.equal(response.status, 200);
      assert.equal(expected.bloqueado, blocked);
      assert.deepEqual(response.body, JSON.parse(JSON.stringify({ ...expected, mensagem })));
    }
  });

  it('should not expose CVV or full card numbers in card responses', async (t) => {
    const { port } = await setup(t);
    const list = await request(port, 'GET', '/cartoes', { authorization: auth() });
    assert.equal(list.status, 200);
    assert.equal(list.body[0].numero, '•••• •••• •••• 1111');
    assert.equal(Object.hasOwn(list.body[0], 'cvv'), false);

    const created = await request(port, 'POST', '/cartoes', {
      authorization: auth(), body: { limite: 100 },
    });
    assert.equal(created.status, 201);
    assert.match(created.body.numero, /^•••• •••• •••• \d{4}$/);
    assert.equal(Object.hasOwn(created.body, 'cvv'), false);

    const updated = await request(port, 'PATCH', `/cartoes/${ids.cardA}/bloquear`, { authorization: auth() });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.numero, '•••• •••• •••• 1111');
    assert.equal(Object.hasOwn(updated.body, 'cvv'), false);
  });

  it('should not assign an account to a spoofed user even when the holder name is correct', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/bill', { authorization: auth(), body: { titular: 'Alice', usuario: ids.userB, saldo: 1 } });
    if (response.status === 201) {
      const created = db.accounts.find((account) => String(account._id) === response.body.id);
      assert.ok(created);
      assert.equal(String(created.usuario), ids.userA);
    } else {
      assert.ok(response.status >= 400 && response.status < 500);
      assert.deepEqual(db.writes, []);
    }
  });

  for (const [method, path, body] of [
    ['GET', `/users/${ids.userB}`], ['PUT', `/users/${ids.userB}`, { nome: 'Intruder' }],
    ['PATCH', `/users/${ids.userB}`, { nome: 'Intruder' }], ['DELETE', `/users/${ids.userB}`],
    ['GET', `/bill/${ids.accountB}`], ['GET', `/${ids.accountB}/saldo`],
    ['PUT', `/bill/saque/${ids.accountB}`, { valor: 1 }], ['PATCH', `/bill/deposito/${ids.accountB}`, { valor: 1 }],
    ['DELETE', `/bill/${ids.accountB}`], ['GET', `/cartoes/${ids.cardB}/limite`],
    ['PATCH', `/cartoes/${ids.cardB}/bloquear`], ['PATCH', `/cartoes/${ids.cardB}/desbloquear`],
    ['PATCH', `/cartoes/${ids.cardB}/limite`, { limite: 5000 }], ['DELETE', `/cartoes/${ids.cardB}`],
    ['GET', `/cartoes/${ids.cardB}/fatura`], ['POST', `/cartoes/${ids.cardB}/compras`, { descricao: 'Intruder', valor: 1 }],
    ['PATCH', `/cartoes/${ids.cardB}/pagar-fatura`],
  ]) {
    it(`should return 404 without writing for another user's ${method} ${path}`, async (t) => {
      const { port, db } = await setup(t);
      const before = JSON.stringify({ users: db.users, accounts: db.accounts, cards: db.cards, invoices: db.invoices });
      const response = await request(port, method, path, { authorization: auth(ids.userA), body });
      assert.equal(response.status, 404);
      assertAbsent(response.body, [passwordB, cardNumberB, 'Compra Bob']);
      assert.deepEqual(db.writes, []);
      if (path.startsWith('/cartoes/') && /\/(fatura|compras|pagar-fatura)$/.test(path)) {
        assert.equal(db.calls.filter((call) => call.model === Fatura.modelName).length, 0);
      }
      assert.equal(JSON.stringify({ users: db.users, accounts: db.accounts, cards: db.cards, invoices: db.invoices }), before);
    });
  }

  for (const [method, path, body] of [
    ['GET', `/bill/${ids.legacyAccount}`], ['GET', `/${ids.legacyAccount}/saldo`],
    ['PUT', `/bill/saque/${ids.legacyAccount}`, { valor: 1 }], ['PATCH', `/bill/deposito/${ids.legacyAccount}`, { valor: 1 }],
    ['DELETE', `/bill/${ids.legacyAccount}`], ['GET', `/cartoes/${ids.legacyCard}/limite`],
    ['PATCH', `/cartoes/${ids.legacyCard}/bloquear`], ['PATCH', `/cartoes/${ids.legacyCard}/desbloquear`],
    ['PATCH', `/cartoes/${ids.legacyCard}/limite`, { limite: 5000 }], ['DELETE', `/cartoes/${ids.legacyCard}`],
    ['GET', `/cartoes/${ids.legacyCard}/fatura`], ['POST', `/cartoes/${ids.legacyCard}/compras`, { descricao: 'Compra', valor: 1 }],
    ['PATCH', `/cartoes/${ids.legacyCard}/pagar-fatura`],
  ]) {
    it(`should deny ${method} ${path} for a legacy resource without a user`, async (t) => {
      const { port, db } = await setup(t);
      const response = await request(port, method, path, { authorization: auth(), body });
      assert.equal(response.status, 404);
      assert.deepEqual(db.writes, []);
    });
  }

  it('should allow a different holder name while ignoring a spoofed user id', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/bill', { authorization: auth(), body: { titular: 'Bob', usuario: ids.userB, saldo: 1 } });
    assert.equal(response.status, 201);
    const created = db.accounts.find((account) => String(account._id) === response.body.id);
    assert.ok(created);
    assert.equal(created.titular, 'Bob');
    assert.equal(String(created.usuario), ids.userA);
    const ownAccounts = await request(port, 'GET', '/bill', { authorization: auth(ids.userA) });
    const otherAccounts = await request(port, 'GET', '/bill', { authorization: auth(ids.userB) });
    assert.ok(ownAccounts.body.some((account) => account._id === response.body.id));
    assert.ok(!otherAccounts.body.some((account) => account._id === response.body.id));
  });

  it('should not accept another user when creating a card', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/cartoes', { authorization: auth(), body: { usuario: ids.userB, limite: 100 } });
    assert.ok(response.status >= 400 && response.status < 500);
    assert.deepEqual(db.writes, []);
    assert.equal(db.cards.length, 3);
  });
});

describe('invoice ownership', () => {
  for (const [method, suffix, body, expectedStatus] of [
    ['GET', 'fatura', undefined, 200],
    ['POST', 'compras', { descricao: 'Own purchase', valor: 1 }, 201],
    ['PATCH', 'pagar-fatura', { contaId: ids.accountA }, 200],
  ]) {
    it(`should allow ${method} ${suffix} on the current user's card`, async (t) => {
      const { port, db } = await setup(t);
      const response = await request(port, method, `/cartoes/${ids.cardA}/${suffix}`, { authorization: auth(), body });
      assert.equal(response.status, expectedStatus);
      assertAbsent(response.body, [cardNumberB, 'Compra Bob']);
      if (method === 'GET') {
        assert.equal(response.body.total, 10);
        assert.ok(JSON.stringify(response.body).includes('Compra Alice'));
        assert.deepEqual(db.writes, []);
      } else if (method === 'POST') {
        const purchase = db.invoices.find((invoice) => String(invoice.cartao) === ids.cardA && invoice.descricao === 'Own purchase');
        assert.ok(purchase);
        assert.deepEqual(response.body, JSON.parse(JSON.stringify({ ...purchase.toObject(), mensagem: 'Compra realizada com sucesso' })));
        assert.equal(db.invoices.find((invoice) => String(invoice._id) === ids.invoiceB).paga, false);
      } else {
        assert.equal(db.invoices.find((invoice) => String(invoice._id) === ids.invoiceA).paga, true);
        assert.equal(db.invoices.find((invoice) => String(invoice._id) === ids.invoiceB).paga, false);
      }
    });
  }
});

describe('Pix source account ownership', () => {
  it('should debit only the selected account owned by the authenticated sender', async (t) => {
    const { port, db } = await setup(t);
    const secondId = '999999999999999999999999';
    const second = new Conta({ _id: secondId, titular: 'Alice', usuario: ids.userA, saldo: 60 });
    db.accounts.push(second);

    const response = await request(port, 'POST', '/pix', {
      authorization: auth(),
      body: { remetente: ids.userA, destinatario: ids.userB, valor: 30, contaOrigemId: secondId },
    });

    assert.equal(response.status, 201);
    assert.equal(db.accounts[0].saldo, 100);
    assert.equal(second.saldo, 30);
    assert.equal(db.accounts[1].saldo, 230);
    assert.equal(db.pix.length, 1);
  });

  it('should reject a sender identity that differs from the JWT before looking up accounts', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/pix', {
      authorization: auth(),
      body: { remetente: ids.userB, destinatario: ids.userA, valor: 30, contaOrigemId: ids.accountB },
    });

    assert.equal(response.status, 403);
    assert.deepEqual(db.calls, []);
    assert.deepEqual(db.writes, []);
  });

  for (const [name, account] of [['another user', ids.accountB], ['legacy', ids.legacyAccount], ['nonexistent', 'eeeeeeeeeeeeeeeeeeeeeeee']]) {
    it(`should reject a ${name} source account without writes`, async (t) => {
      const { port, db } = await setup(t);
      const response = await request(port, 'POST', '/pix', {
        authorization: auth(),
        body: { remetente: ids.userA, destinatario: ids.userB, valor: 30, contaOrigemId: account },
      });

      assert.equal(response.status, 404);
      assert.deepEqual(db.writes, []);
      assert.deepEqual(db.accounts.map(conta => conta.saldo), [100, 200, 300]);
    });
  }
});

describe('response messages and internal error privacy', () => {
  it('should return a generic registration error when user lookup fails', async (t) => {
    const { port, db } = await setup(t);
    User.findOne.mock.mockImplementation(() => { throw new Error('private details'); });

    const response = await request(port, 'POST', '/users', {
      body: { nome: 'Test', email: 'test@example.invalid', profissao: 'Tester', idade: 30, senha: 'test-password' },
    });

    assert.equal(User.findOne.mock.callCount(), 1);
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { mensagem: 'Erro ao cadastrar usuário' });
    assert.doesNotMatch(JSON.stringify(response.body), /private details/);
    assert.deepEqual(db.writes, []);
  });

  it('should return only a generic message when account lookup fails', async (t) => {
    const { port } = await setup(t);
    Conta.findOne.mock.mockImplementation(() => { throw new Error('private details'); });

    const response = await request(port, 'GET', `/bill/${ids.accountA}`, { authorization: auth() });

    assert.equal(Conta.findOne.mock.callCount(), 1);
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { mensagem: 'Erro ao buscar conta' });
    assert.doesNotMatch(JSON.stringify(response.body), /private details/);
  });

  it('should preserve Pix fields in the HTTP response and add a success message', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'POST', '/pix', {
      authorization: auth(), body: { remetente: ids.userA, destinatario: ids.userB, valor: 30, descricao: 'Teste' },
    });
    assert.equal(response.status, 201);
    assert.equal(db.pix.length, 1);
    assert.deepEqual(response.body, JSON.parse(JSON.stringify({ ...db.pix[0].toObject(), mensagem: 'Pix enviado com sucesso' })));
    assert.equal(db.accounts[0].saldo, 70);
    assert.equal(db.accounts[1].saldo, 230);
  });

  for (const [name, method, path, body, model, operation, mensagem] of [
    ['create card', 'POST', '/cartoes', { limite: 100 }, Cartao, 'create', 'Não foi possível criar o cartão virtual'],
    ['list cards', 'GET', '/cartoes', undefined, Cartao, 'find', 'Não foi possível listar os cartões virtuais'],
    ['block card', 'PATCH', `/cartoes/${ids.cardA}/bloquear`, undefined, Cartao, 'findOneAndUpdate', 'Não foi possível bloquear o cartão'],
    ['unblock card', 'PATCH', `/cartoes/${ids.cardA}/desbloquear`, undefined, Cartao, 'findOneAndUpdate', 'Não foi possível desbloquear o cartão'],
    ['delete card', 'DELETE', `/cartoes/${ids.cardA}`, undefined, Cartao, 'findOneAndDelete', 'Não foi possível excluir o cartão'],
    ['update limit', 'PATCH', `/cartoes/${ids.cardA}/limite`, { limite: 500 }, Cartao, 'findOneAndUpdate', 'Não foi possível atualizar o limite do cartão'],
    ['get limit', 'GET', `/cartoes/${ids.cardA}/limite`, undefined, Cartao, 'findOne', 'Não foi possível consultar o limite do cartão'],
    ['create purchase', 'POST', `/cartoes/${ids.cardA}/compras`, { descricao: 'Teste', valor: 10 }, Fatura, 'create', 'Não foi possível realizar a compra'],
    ['get invoice', 'GET', `/cartoes/${ids.cardA}/fatura`, undefined, Fatura, 'find', 'Não foi possível consultar a fatura'],
    ['pay invoice', 'PATCH', `/cartoes/${ids.cardA}/pagar-fatura`, { contaId: ids.accountA }, Fatura.db, 'transaction', 'Não foi possível concluir o pagamento da fatura'],
    ['send Pix', 'POST', '/pix', { remetente: ids.userA, destinatario: ids.userB, valor: 30 }, Conta, 'find', 'Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente.'],
    ['get Pix statement', 'GET', `/pix/extrato/${ids.userA}`, undefined, Pix, 'find', 'Não foi possível consultar o extrato Pix'],
    ['list Pix recipients', 'GET', '/pix/destinatarios', undefined, User, 'find', 'Não foi possível carregar os destinatários'],
  ]) {
    it(`should return a generic error for ${name} without leaking database details`, async (t) => {
      const { port } = await setup(t);
      model[operation].mock.mockImplementation(() => { throw new Error('private database details'); });
      const response = await request(port, method, path, { authorization: auth(), body });
      assert.equal(response.status, 500);
      assert.deepEqual(response.body, { erro: mensagem });
      assert.doesNotMatch(JSON.stringify(response.body), /private database details/);
    });
  }

  it('should preserve business errors when a card is blocked or its limit is exceeded', async (t) => {
    const { port, db } = await setup(t);
    const path = `/cartoes/${ids.cardA}/compras`;
    db.cards[0].bloqueado = true;
    const blocked = await request(port, 'POST', path, { authorization: auth(), body: { descricao: 'Teste', valor: 1 } });
    assert.equal(blocked.status, 400);
    assert.deepEqual(blocked.body, { erro: 'Cartão bloqueado' });
    db.cards[0].bloqueado = false;
    const exceeded = await request(port, 'POST', path, { authorization: auth(), body: { descricao: 'Teste', valor: 1000 } });
    assert.equal(exceeded.status, 400);
    assert.deepEqual(exceeded.body, { erro: 'Limite insuficiente' });
    assert.deepEqual(db.writes, []);
  });
});

describe('invoice payment', () => {
  const path = `/cartoes/${ids.cardA}/pagar-fatura`;
  const pay = (port, contaId = ids.accountA) => request(port, 'PATCH', path, { authorization: auth(), body: { contaId } });

  it('should debit the selected account for all pending purchases only once', async (t) => {
    const { port, db } = await setup(t);
    db.invoices.push(new Fatura({ cartao: ids.cardA, descricao: 'Second', valor: 15.5, paga: false }));
    const response = await pay(port);
    assert.equal(response.status, 200);
    assert.equal(db.accounts[0].saldo, 74.5);
    assert.equal(db.accounts[1].saldo, 200);
    assert.ok(db.invoices.filter(invoice => String(invoice.cartao) === ids.cardA).every(invoice => invoice.paga));
    assert.equal((await pay(port)).status, 400);
    assert.equal(db.accounts[0].saldo, 74.5);
  });

  it('should reject insufficient balance without changing purchases or accounts', async (t) => {
    const { port, db } = await setup(t);
    db.accounts[0].saldo = 9;
    const response = await pay(port);
    assert.equal(response.status, 400);
    assert.match(response.body.erro, /Saldo insuficiente/);
    assert.equal(db.accounts[0].saldo, 9);
    assert.equal(db.invoices[0].paga, false);
  });

  for (const [label, account, status] of [
    ['another user', ids.accountB, 404], ['legacy account', ids.legacyAccount, 404],
    ['unknown account', '999999999999999999999999', 404], ['invalid account', 'invalid', 400],
  ]) {
    it(`should reject ${label} without changing balances or invoices`, async (t) => {
      const { port, db } = await setup(t);
      assert.equal((await pay(port, account)).status, status);
      assert.deepEqual(db.accounts.map(item => item.saldo), [100, 200, 300]);
      assert.equal(db.invoices[0].paga, false);
    });
  }

  it('should reject a missing account identifier', async (t) => {
    const { port, db } = await setup(t);
    const response = await request(port, 'PATCH', path, { authorization: auth(), body: {} });
    assert.equal(response.status, 400);
    assert.equal(db.accounts[0].saldo, 100);
  });

  it('should reject invalid purchase values without marking any as paid', async (t) => {
    const { port, db } = await setup(t);
    db.invoices[0].valor = -10;
    assert.equal((await pay(port)).status, 400);
    assert.equal(db.accounts[0].saldo, 100);
    assert.equal(db.invoices[0].paga, false);
  });

  it('should leave a purchase inserted after the calculation pending', async (t) => {
    const { port, db } = await setup(t);
    const originalUpdate = Fatura.updateMany;
    Fatura.updateMany = (...args) => {
      db.invoices.push(new Fatura({ cartao: ids.cardA, descricao: 'Concurrent purchase', valor: 12, paga: false }));
      return originalUpdate(...args);
    };
    t.after(() => { Fatura.updateMany = originalUpdate; });
    assert.equal((await pay(port)).status, 200);
    assert.equal(db.accounts[0].saldo, 90);
    assert.equal(db.invoices[0].paga, true);
    assert.equal(db.invoices.at(-1).paga, false);
  });

  it('should roll back a debit when marking purchases fails', async (t) => {
    const { port, db } = await setup(t);
    Fatura.updateMany.mock.mockImplementation(() => { throw new Error('simulated database failure'); });
    assert.equal((await pay(port)).status, 500);
    assert.equal(db.accounts[0].saldo, 100);
    assert.equal(db.invoices[0].paga, false);
  });

  it('should debit only once for simultaneous requests in the transactional model', async (t) => {
    const { port, db } = await setup(t);
    const responses = await Promise.all([pay(port), pay(port)]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 400]);
    assert.equal(db.accounts[0].saldo, 90);
    assert.equal(db.invoices[0].paga, true);
  });
});
