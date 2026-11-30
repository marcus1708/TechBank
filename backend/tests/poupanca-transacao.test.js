'use strict';

require('ts-node/register');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Conta = require('../src/models/Conta').default;
const Poupanca = require('../src/models/poupanca.model').default;
const Movimentacao = require('../src/models/movimentacaoPoupanca.model').default;
const { guardar, resgatar, consultarPoupanca } = require('../src/controllers/poupanca.controller');

const user = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const other = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const account = '111111111111111111111111';
const errorMessage = 'Não foi possível confirmar a movimentação. Consulte os saldos antes de tentar novamente.';

function response() {
  return { locals: { usuarioId: user }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
function query(run) {
  return { session() { return this; }, sort() { return this; }, then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); } };
}
function matches(doc, filter) {
  return Object.entries(filter).every(([key, value]) => {
    const actual = doc[key];
    if (value && typeof value === 'object' && !(value instanceof mongoose.Types.ObjectId)) {
      return Object.entries(value).every(([op, expected]) => {
        if (op === '$eq') return actual === expected;
        if (op === '$gte') return actual >= expected;
        throw new Error('Unexpected condition');
      });
    }
    return String(actual) === String(value);
  });
}

function mockDb(t, options = {}) {
  const state = {
    accounts: [new Conta({ _id: account, usuario: options.owner || user, titular: 'Alice', saldo: options.accountBalance ?? 100 })],
    savings: options.savings === undefined ? [] : [new Poupanca({ _id: user, usuario: user, saldoCentavos: options.savings })],
    movements: [], transactions: 0, calls: [],
  };
  const collections = [[Conta, state.accounts], [Poupanca, state.savings], [Movimentacao, state.movements]];
  const previousBuffering = mongoose.get('bufferCommands');
  mongoose.set('bufferCommands', false);
  t.after(() => mongoose.set('bufferCommands', previousBuffering));
  let pending = Promise.resolve();
  let duplicatesRemaining = options.duplicateCount || 0;
  t.mock.method(Poupanca.db, 'transaction', async callback => {
    state.transactions++;
    if (options.unsupported) throw new Error('private: transaction not supported');
    const prior = pending;
    let release;
    pending = new Promise(resolve => { release = resolve; });
    await prior;
    const snapshot = collections.map(([Model, docs]) => docs.map(doc => new Model(doc.toObject())));
    try {
      const result = await callback({ transactionId: state.transactions });
      if (options.commitError) throw new Error('private: commit failed');
      return result;
    } catch (error) {
      collections.forEach(([, docs], index) => docs.splice(0, docs.length, ...snapshot[index]));
      throw error;
    } finally { release(); }
  });
  for (const [Model, docs] of collections) {
    t.mock.method(Model, 'findOne', filter => {
      state.calls.push({ model: Model.modelName, operation: 'findOne', filter });
      return query(() => docs.find(doc => matches(doc, filter)) || null);
    });
    t.mock.method(Model, 'find', filter => {
      state.calls.push({ model: Model.modelName, operation: 'find', filter });
      return query(() => docs.filter(doc => matches(doc, filter)));
    });
    t.mock.method(Model, 'findOneAndUpdate', (filter, update, opts) => {
      state.calls.push({ model: Model.modelName, operation: 'update', filter, opts });
      assert.ok(opts.session, 'write requires session');
      return query(() => {
        if (options.failUpdate === Model.modelName) throw new Error('private: write failed');
        if (options.rejectUpdate === Model.modelName) return null;
        const doc = docs.find(item => matches(item, filter));
        if (!doc) return null;
        doc.set(update.$set);
        return doc;
      });
    });
    t.mock.method(Model, 'create', async (values, opts) => {
      state.calls.push({ model: Model.modelName, operation: 'create', values, opts });
      assert.ok(opts.session, 'create requires session');
      if (options.failCreate === Model.modelName) throw new Error('private: create failed');
      if (Model === Poupanca && duplicatesRemaining > 0) {
        duplicatesRemaining--;
        const error = new Error('duplicate');
        error.code = 11000;
        error.keyPattern = options.duplicatePattern || { _id: 1 };
        throw error;
      }
      const created = values.map(value => {
        if (docs.some(doc => String(doc._id) === String(value._id))) {
          const error = new Error('duplicate'); error.code = 11000; error.keyPattern = { _id: 1 }; throw error;
        }
        const doc = new Model(value);
        if (Model === Movimentacao) doc.createdAt = new Date('2024-01-01T00:00:00.000Z');
        docs.push(doc);
        return doc;
      });
      return created;
    });
  }
  return state;
}
const invoke = async (handler, body = { contaId: account, valor: 10 }) => {
  const res = response();
  await handler({ body }, res);
  return res;
};

describe('savings transactions', () => {
  it('should create a zero-based savings account only on the first successful deposit', async t => {
    const db = mockDb(t);
    const res = await invoke(guardar, { contaId: account, valor: 12.34, usuario: other, usuarioId: other });
    assert.deepEqual(res.body, { mensagem: 'Valor guardado com sucesso' });
    assert.equal(res.code, 200);
    assert.equal(db.accounts[0].saldo, 87.66);
    assert.equal(db.savings.length, 1);
    assert.equal(String(db.savings[0]._id), user);
    assert.equal(String(db.savings[0].usuario), user);
    assert.equal(db.savings[0].saldoCentavos, 1234);
    assert.equal(db.movements.length, 1);
    assert.equal(String(db.movements[0].usuario), user);
    const accountWrite = db.calls.find(c => c.model === 'Conta' && c.operation === 'update');
    assert.deepEqual(accountWrite.filter.saldo, { $eq: 100, $gte: 12.34 });
  });

  it('should transfer the complete savings balance into the selected account', async t => {
    const db = mockDb(t, { savings: 2500 });
    const res = await invoke(resgatar, { contaId: account, valor: 25 });
    assert.equal(res.code, 200);
    assert.deepEqual(res.body, { mensagem: 'Valor resgatado com sucesso' });
    assert.equal(db.accounts[0].saldo, 125);
    assert.equal(db.savings[0].saldoCentavos, 0);
    assert.equal(db.movements[0].tipo, 'resgatar');
    assert.deepEqual(db.calls.find(c => c.model === 'Poupanca' && c.operation === 'update').filter.saldoCentavos, { $eq: 2500, $gte: 2500 });
  });

  it('should return the statement without writes and scope every query by authenticated identity', async t => {
    const db = mockDb(t, { savings: 500 });
    db.movements.push(new Movimentacao({ usuario: user, tipo: 'guardar', conta: account, valorCentavos: 500, createdAt: new Date('2024-01-01T00:00:00Z') }));
    db.movements.push(new Movimentacao({ usuario: other, tipo: 'guardar', conta: account, valorCentavos: 900, createdAt: new Date('2024-01-01T00:00:00Z') }));
    const res = response();
    await consultarPoupanca({}, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.saldo, 5);
    assert.deepEqual(res.body.movimentacoes.map(({ tipo, valor, conta, createdAt }) => ({ tipo, valor, conta, createdAt })), [{ tipo: 'guardar', valor: 5, conta: account, createdAt: '2024-01-01T00:00:00.000Z' }]);
    assert.deepEqual(db.calls.map(c => c.filter), [{ _id: user, usuario: user }, { usuario: user }]);
    assert.equal(db.transactions, 0);
  });

  it('should not create savings when no savings account exists on read or withdrawal', async t => {
    const db = mockDb(t);
    const res = response();
    await consultarPoupanca({}, res);
    assert.deepEqual(res.body, { saldo: 0, movimentacoes: [] });
    assert.equal((await invoke(resgatar)).code, 400);
    assert.equal(db.savings.length, 0);
    assert.equal(db.accounts[0].saldo, 100);
  });

  for (const [name, value] of [['undefined', undefined], ['null', null], ['string', '1'], ['zero', 0], ['negative', -1], ['NaN', NaN], ['infinity', Infinity], ['fractional cents', 1.001], ['near cent', 0.010000000001], ['unsafe range', 10000000000.01]]) {
    it(`should reject ${name} without entering a transaction`, async t => {
      const db = mockDb(t);
      assert.equal((await invoke(guardar, { contaId: account, valor: value })).code, 400);
      assert.equal(db.transactions, 0);
    });
  }
  for (const invalid of ['', 'g'.repeat(24), `${account}\n`, 1, null]) {
    it(`should reject invalid account identifier ${JSON.stringify(invalid)}`, async t => {
      const db = mockDb(t);
      assert.equal((await invoke(guardar, { contaId: invalid, valor: 1 })).code, 400);
      assert.equal(db.transactions, 0);
    });
  }
  it('should reject accounts belonging to another user without writes', async t => {
    const db = mockDb(t, { owner: other });
    assert.equal((await invoke(guardar)).code, 404);
    assert.equal(db.accounts[0].saldo, 100);
    assert.equal(db.savings.length, 0);
  });
  it('should handle floating-point residue in an existing account balance without losing a cent', async t => {
    const db = mockDb(t, { accountBalance: 0.1 + 0.2 });
    const res = await invoke(guardar, { contaId: account, valor: 0.3 });
    assert.equal(res.code, 200);
    assert.equal(db.accounts[0].saldo, 0);
    assert.equal(db.savings[0].saldoCentavos, 30);
  });
  for (const balance of [1.001, 1.000001, -1, 10000000000.01, Infinity, NaN]) {
    it(`should reject invalid existing account balance ${balance}`, async t => {
      const db = mockDb(t);
      db.accounts[0]._doc.saldo = balance;
      assert.equal((await invoke(guardar, { contaId: account, valor: 0.01 })).code, 400);
      assert.equal(db.savings.length, 0);
      assert.equal(db.movements.length, 0);
    });
  }
  for (const balance of [-1, 1.5, 1000000000001, Infinity, NaN, null]) {
    it(`should reject invalid savings balance ${balance}`, async t => {
      const db = mockDb(t, { savings: 1 });
      db.savings[0]._doc.saldoCentavos = balance;
      assert.equal((await invoke(guardar, { contaId: account, valor: 0.01 })).code, 400);
      assert.equal(db.accounts[0].saldo, 100);
      assert.equal(db.movements.length, 0);
    });
  }
  for (const [name, opts, handler, value] of [
    ['insufficient account funds', {}, guardar, 100.01],
    ['insufficient savings funds', { savings: 500 }, resgatar, 5.01],
    ['savings balance overflow', { savings: 1000000000000 }, guardar, 0.01],
    ['account balance overflow', { savings: 100, accountBalance: 10000000000 }, resgatar, 0.01],
  ]) {
    it(`should reject ${name} without changing balances`, async t => {
      const db = mockDb(t, opts);
      const before = JSON.stringify([db.accounts, db.savings, db.movements]);
      assert.equal((await invoke(handler, { contaId: account, valor: value })).code, 400);
      assert.equal(JSON.stringify([db.accounts, db.savings, db.movements]), before);
    });
  }
  for (const [name, opts] of [
    ['unsupported transactions', { unsupported: true }],
    ['account write error', { failUpdate: 'Conta' }],
    ['savings write error', { failUpdate: 'Poupanca' }],
    ['account conditional conflict', { rejectUpdate: 'Conta' }],
    ['savings conditional conflict', { rejectUpdate: 'Poupanca' }],
    ['history write error', { failCreate: 'MovimentacaoPoupanca' }],
    ['commit error', { commitError: true }],
  ]) {
    it(`should roll back and return a generic error on ${name}`, async t => {
      const db = mockDb(t, opts);
      const res = await invoke(guardar);
      assert.equal(res.code, 500);
      assert.deepEqual(res.body, { erro: errorMessage });
      assert.equal(db.accounts[0].saldo, 100);
      assert.equal(db.savings.length, 0);
      assert.equal(db.movements.length, 0);
    });
  }
  it('should retry a duplicate native identifier in a fresh transaction', async t => {
    const db = mockDb(t, { duplicateCount: 1 });
    const res = await invoke(guardar);
    assert.equal(res.code, 200);
    assert.equal(db.transactions, 2);
    assert.equal(db.accounts[0].saldo, 90);
    assert.equal(db.savings.length, 1);
    assert.equal(db.savings[0].saldoCentavos, 1000);
    assert.equal(db.movements.length, 1);
  });
  it('should not retry a duplicate on an unrelated index', async t => {
    const db = mockDb(t, { duplicateCount: 1, duplicatePattern: { usuario: 1 } });
    const res = await invoke(guardar);
    assert.equal(res.code, 500);
    assert.equal(db.transactions, 1);
    assert.equal(db.accounts[0].saldo, 100);
    assert.equal(db.savings.length, 0);
  });
  it('should bound retries for persistent duplicate identifiers', async t => {
    const db = mockDb(t, { duplicateCount: 5 });
    assert.equal((await invoke(guardar)).code, 500);
    assert.equal(db.transactions, 3);
    assert.equal(db.accounts[0].saldo, 100);
    assert.equal(db.savings.length, 0);
  });
  it('should prevent two simultaneous withdrawals from spending the same savings', async t => {
    const db = mockDb(t, { savings: 1000 });
    const results = await Promise.all([invoke(resgatar, { contaId: account, valor: 10 }), invoke(resgatar, { contaId: account, valor: 10 })]);
    assert.deepEqual(results.map(r => r.code).sort(), [200, 400]);
    assert.equal(db.accounts[0].saldo, 110);
    assert.equal(db.savings[0].saldoCentavos, 0);
    assert.equal(db.movements.length, 1);
  });
  it('should prevent two first deposits from creating duplicate savings accounts', async t => {
    const db = mockDb(t);
    const results = await Promise.all([invoke(guardar), invoke(guardar)]);
    assert.deepEqual(results.map(r => r.code), [200, 200]);
    assert.equal(db.accounts[0].saldo, 80);
    assert.equal(db.savings.length, 1);
    assert.equal(db.savings[0].saldoCentavos, 2000);
    assert.equal(db.movements.length, 2);
  });
});
