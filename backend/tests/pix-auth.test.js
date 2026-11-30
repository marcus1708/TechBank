'use strict';

require('ts-node/register');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const Pix = require('../src/models/Pix').default;
const Conta = require('../src/models/Conta').default;
const User = require('../src/models/User').default;
const pixRouter = require('../src/routes/pix.routes').default;
const userRouter = require('../src/routes/user.routes').default;

const secret = 'a'.repeat(32);
const otherSecret = 'b'.repeat(32);
const userId = 'abcdef0123456789abcdef01';
const otherId = '1234567890abcdef12345678';
const transfer = { remetente: userId, destinatario: otherId, valor: 10 };
const credentials = { email: 'test@example.invalid', senha: 'test-password' };

function setSecret(t, value) {
  const original = process.env.JWT_SECRET;
  t.after(() => {
    if (original === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = original;
  });
  if (value === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = value;
}

function token(payload = { id: userId }, options = {}) {
  return jwt.sign(payload, secret, { algorithm: 'HS256', expiresIn: '1h', ...options });
}

function mockDatabase(t, { user = null } = {}) {
  return {
    pixFind: t.mock.method(Pix, 'find', async () => []),
    accountFind: t.mock.method(Conta, 'find', () => ({ limit: async () => [] })),
    pixCreate: t.mock.method(Pix, 'create', async () => { throw new Error('Unexpected Pix write'); }),
    accountSave: t.mock.method(Conta.prototype, 'save', async () => { throw new Error('Unexpected account write'); }),
    userFindOne: t.mock.method(User, 'findOne', async () => user),
    userFind: t.mock.method(User, 'find', () => ({ select: () => ({ sort: async () => [] }) })),
  };
}

function registeredUser() {
  return {
    _id: userId,
    nome: 'Test User',
    email: credentials.email,
    profissao: 'Tester',
    idade: 30,
    senha: credentials.senha,
  };
}

function assertNoPixQueries(mocks) {
  for (const key of ['pixFind', 'accountFind', 'pixCreate', 'accountSave', 'userFind']) {
    assert.equal(mocks[key].mock.callCount(), 0, `blocked request must not run ${key}`);
  }
}

async function startServer(t) {
  const app = express();
  app.use(express.json());
  app.use('/pix', pixRouter);
  app.use('/users', userRouter);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  return server.address().port;
}

function request(port, method, path, { authorization, body } = {}) {
  const headers = {};
  if (authorization !== undefined) headers.authorization = authorization;
  const data = body === undefined ? undefined : JSON.stringify(body);
  if (data !== undefined) headers['content-type'] = 'application/json';

  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : undefined });
        } catch (error) {
          reject(error);
        }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(data);
  });
}

const endpoints = [
  { name: 'transfer', method: 'POST', path: '/pix', body: transfer },
  { name: 'statement', method: 'GET', path: `/pix/extrato/${userId}` },
  { name: 'recipients', method: 'GET', path: '/pix/destinatarios' },
];

describe('Pix HTTP authentication', () => {
  for (const endpoint of endpoints) {
    for (const [name, value] of [['missing', undefined], ['empty', ''], ['short', 'a'.repeat(31)]]) {
      it(`should return 503 for ${name} secret on ${endpoint.name} without database access`, async (t) => {
        setSecret(t, value);
        const mocks = mockDatabase(t);
        const port = await startServer(t);

        const response = await request(port, endpoint.method, endpoint.path, {
          authorization: `Bearer ${token()}`,
          body: endpoint.body,
        });

        assert.equal(response.status, 503);
        assertNoPixQueries(mocks);
      });
    }

    const invalidAuthorizations = [
      ['missing', undefined],
      ['empty', ''],
      ['wrong scheme', `Basic ${token()}`],
      ['missing bearer token', 'Bearer'],
      ['malformed token', 'Bearer not-a-jwt'],
      ['extra bearer value', `Bearer ${token()} extra`],
      ['invalid signature', `Bearer ${jwt.sign({ id: userId }, otherSecret, { expiresIn: '1h' })}`],
      ['expired token', `Bearer ${token({ id: userId }, { expiresIn: -1 })}`],
      ['incorrect algorithm', `Bearer ${token({ id: userId }, { algorithm: 'HS384' })}`],
      ['unsigned token', `Bearer ${jwt.sign({ id: userId, exp: Math.floor(Date.now() / 1000) + 3600 }, '', { algorithm: 'none' })}`],
      ['missing id', `Bearer ${token({})}`],
      ['null id', `Bearer ${token({ id: null })}`],
      ['numeric id', `Bearer ${token({ id: 123 })}`],
      ['empty id', `Bearer ${token({ id: '' })}`],
      ['invalid id', `Bearer ${token({ id: 'g'.repeat(24) })}`],
      ['short id', `Bearer ${token({ id: userId.slice(1) })}`],
      ['string payload', `Bearer ${jwt.sign('payload', secret)}`],
    ];

    for (const [name, authorization] of invalidAuthorizations) {
      it(`should return 401 for ${name} on ${endpoint.name} without database access`, async (t) => {
        setSecret(t, secret);
        const mocks = mockDatabase(t);
        const port = await startServer(t);

        const response = await request(port, endpoint.method, endpoint.path, {
          authorization,
          body: endpoint.body,
        });

        assert.equal(response.status, 401);
        assertNoPixQueries(mocks);
      });
    }
  }

  it('should reject a transfer by a different authenticated user without database access', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    const port = await startServer(t);

    const response = await request(port, 'POST', '/pix', {
      authorization: `Bearer ${token()}`,
      body: { ...transfer, remetente: otherId },
    });

    assert.equal(response.status, 403);
    assertNoPixQueries(mocks);
  });

  for (const [name, remetente] of [['missing', undefined], ['null', null], ['numeric', 123]]) {
    it(`should reject a ${name} transfer sender without database access`, async (t) => {
      setSecret(t, secret);
      const mocks = mockDatabase(t);
      const port = await startServer(t);

      const response = await request(port, 'POST', '/pix', {
        authorization: `Bearer ${token()}`,
        body: { ...transfer, remetente },
      });

      assert.equal(response.status, 403);
      assertNoPixQueries(mocks);
    });
  }

  it('should reject another user statement without database access', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    const port = await startServer(t);

    const response = await request(port, 'GET', `/pix/extrato/${otherId}`, {
      authorization: `Bearer ${token()}`,
    });

    assert.equal(response.status, 403);
    assertNoPixQueries(mocks);
  });

  it('should pass a valid transfer to the controller and query the specified accounts', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    const port = await startServer(t);

    const response = await request(port, 'POST', '/pix', {
      authorization: `Bearer ${token()}`,
      body: transfer,
    });

    assert.equal(response.status, 404);
    assert.deepEqual(mocks.accountFind.mock.calls.map((call) => call.arguments), [
      [{ usuario: userId }],
      [{ usuario: otherId }],
    ]);
    assert.equal(mocks.pixFind.mock.callCount(), 0);
    assert.equal(mocks.pixCreate.mock.callCount(), 0);
    assert.equal(mocks.accountSave.mock.callCount(), 0);
  });

  it('should return empty sent and received arrays when the statement has no transactions', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    const port = await startServer(t);

    const response = await request(port, 'GET', `/pix/extrato/${userId}`, {
      authorization: `Bearer ${token()}`,
    });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { enviados: [], recebidos: [] });
    assert.deepEqual(mocks.pixFind.mock.calls.map((call) => call.arguments), [
      [{ remetente: userId }],
      [{ destinatario: userId }],
    ]);
  });

  it('should return an error when the statement query fails', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    mocks.pixFind.mock.mockImplementation(async () => { throw new Error('Statement query failed'); });
    const port = await startServer(t);

    const response = await request(port, 'GET', `/pix/extrato/${userId}`, {
      authorization: `Bearer ${token()}`,
    });

    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { erro: 'Não foi possível consultar o extrato Pix' });
    assert.equal(mocks.pixCreate.mock.callCount(), 0);
    assert.equal(mocks.accountSave.mock.callCount(), 0);
  });

  it('should return the authenticated user statement from the controller', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    const sent = [{ remetente: userId, destinatario: otherId, valor: 10 }];
    const received = [{ remetente: otherId, destinatario: userId, valor: 20 }];
    mocks.pixFind.mock.mockImplementation(async (filter) => (filter.remetente ? sent : received));
    const port = await startServer(t);

    const response = await request(port, 'GET', `/pix/extrato/${userId}`, {
      authorization: `Bearer ${token()}`,
    });

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { enviados: sent, recebidos: received });
    assert.deepEqual(mocks.pixFind.mock.calls.map((call) => call.arguments), [
      [{ remetente: userId }],
      [{ destinatario: userId }],
    ]);
    assert.equal(mocks.accountFind.mock.callCount(), 0);
  });
});

describe('Pix recipient directory', () => {
  it('should return only names and identifiers of other users', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    let projection;
    let order;
    mocks.userFind.mock.mockImplementation(() => ({
      select(fields) {
        projection = fields;
        return { sort(value) { order = value; return Promise.resolve([{ _id: otherId, nome: 'Alice', senha: 'secret', email: 'private' }]); } };
      },
    }));
    const port = await startServer(t);
    const response = await request(port, 'GET', '/pix/destinatarios?usuarioId=ignored', { authorization: `Bearer ${token()}` });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, [{ _id: otherId, nome: 'Alice' }]);
    assert.deepEqual(mocks.userFind.mock.calls[0].arguments, [{ _id: { $ne: userId } }]);
    assert.equal(projection, '_id nome');
    assert.deepEqual(order, { nome: 1, _id: 1 });
  });

  it('should return an empty array when there are no other users', async (t) => {
    setSecret(t, secret);
    mockDatabase(t);
    const port = await startServer(t);
    const response = await request(port, 'GET', '/pix/destinatarios', { authorization: `Bearer ${token()}` });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, []);
  });

  it('should return a generic error on database failure', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t);
    mocks.userFind.mock.mockImplementation(() => ({ select: () => ({ sort: async () => { throw new Error('private database details'); } }) }));
    const port = await startServer(t);
    const response = await request(port, 'GET', '/pix/destinatarios', { authorization: `Bearer ${token()}` });
    assert.equal(response.status, 500);
    assert.doesNotMatch(JSON.stringify(response.body), /private database details/);
  });
});

describe('user login HTTP JWT configuration', () => {
  it('should issue tokens signed with the environment secret read at request time', async (t) => {
    setSecret(t, secret);
    const mocks = mockDatabase(t, { user: registeredUser() });
    const port = await startServer(t);

    const first = await request(port, 'POST', '/users/login', { body: credentials });
    process.env.JWT_SECRET = otherSecret;
    const second = await request(port, 'POST', '/users/login', { body: credentials });

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(jwt.verify(first.body.token, secret, { algorithms: ['HS256'] }).id, userId);
    assert.equal(jwt.verify(second.body.token, otherSecret, { algorithms: ['HS256'] }).id, userId);
    assert.throws(() => jwt.verify(second.body.token, secret, { algorithms: ['HS256'] }));
    assert.equal(mocks.userFindOne.mock.callCount(), 2);
  });

  for (const [name, value] of [['missing', undefined], ['empty', ''], ['short', 'a'.repeat(31)]]) {
    it(`should return 503 for ${name} secret after user lookup and issue no token`, async (t) => {
      setSecret(t, value);
      const mocks = mockDatabase(t, { user: registeredUser() });
      const port = await startServer(t);

      const response = await request(port, 'POST', '/users/login', { body: credentials });

      assert.equal(response.status, 503);
      assert.equal(response.body.token, undefined);
      assert.equal(mocks.userFindOne.mock.callCount(), 1);
      assertNoPixQueries(mocks);
    });
  }
});
