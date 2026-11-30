const { before, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const esbuild = require("esbuild");

let PixPage;
let PixContent;
let current;
let currentUser = "111111111111111111111111";
let requests;
let notices;

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const mocks = {
  react: {
    createContext: value => ({ value }),
    useContext: () => notice => notices.push(notice),
    useLayoutEffect(effect, deps) { return mocks.react.useEffect(effect, deps); },
    useState(initial) {
      const runner = current;
      const index = runner.cursor++;
      if (!(index in runner.hooks)) runner.hooks[index] = typeof initial === "function" ? initial() : initial;
      return [runner.hooks[index], value => {
        runner.hooks[index] = typeof value === "function" ? value(runner.hooks[index]) : value;
      }];
    },
    useRef(initial) {
      const runner = current;
      const index = runner.cursor++;
      if (!(index in runner.hooks)) runner.hooks[index] = { current: initial };
      return runner.hooks[index];
    },
    useEffect(effect, deps) {
      const runner = current;
      const index = runner.cursor++;
      const old = runner.hooks[index];
      if (!old || !deps || deps.some((value, i) => !Object.is(value, old.deps[i]))) {
        runner.effects.push(() => {
          old?.cleanup?.();
          runner.hooks[index] = { deps, cleanup: effect() };
        });
      }
    },
  },
  jsx: {
    Fragment: Symbol("Fragment"),
    jsx: (type, props, key) => ({ type, props: props || {}, key }),
    jsxs: (type, props, key) => ({ type, props: props || {}, key }),
  },
  router: new Proxy({}, { get: (_, name) => name }),
  icons: new Proxy({}, { get: (_, name) => name }),
  auth: { useAuth: () => ({ usuarioLogado: currentUser ? { _id: currentUser } : null }) },
  api: {
    get(url) { const request = { method: "get", url, ...deferred() }; requests.push(request); return request.promise; },
    post(url, body) { const request = { method: "post", url, body, ...deferred() }; requests.push(request); return request.promise; },
  },
};

before(async () => {
  globalThis.__pixTestMocks = mocks;
  const source = fs.readFileSync(path.join(__dirname, "../src/App.tsx"), "utf8");
  const moduleNames = {
    react: "react",
    "react/jsx-runtime": "jsx",
    "react-router-dom": "router",
    "lucide-react": "icons",
    "./contexts/AuthContext": "auth",
    "./services/api": "api",
  };
  const result = await esbuild.build({
    stdin: { contents: `${source}\nexport { PixPage, PixContent };`, loader: "tsx", resolveDir: path.join(__dirname, "../src") },
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    plugins: [{
      name: "isolated-pix-mocks",
      setup(build) {
        build.onResolve({ filter: /.*/ }, args => {
          if (moduleNames[args.path]) return { path: moduleNames[args.path], namespace: "mock" };
          if (args.path.endsWith(".css")) return { path: "css", namespace: "mock" };
          throw new Error(`Unexpected import: ${args.path}`);
        });
        build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({
          contents: args.path === "css" ? "" : `module.exports = globalThis.__pixTestMocks.${args.path};`,
          loader: "js",
        }));
      },
    }],
  });
  const loaded = new Module("pix-test-bundle", module);
  loaded.filename = path.join(__dirname, "pix-test-bundle.cjs");
  loaded.paths = module.paths;
  loaded._compile(result.outputFiles[0].text, loaded.filename);
  ({ PixPage, PixContent } = loaded.exports);
});

function resolveTree(node) {
  if (Array.isArray(node)) return node.map(resolveTree);
  if (node == null || typeof node !== "object") return node;
  if (node.type === mocks.jsx.Fragment) return resolveTree(node.props.children);
  if (typeof node.type === "function") return resolveTree(node.type(node.props));
  return { ...node, children: resolveTree(node.props.children) };
}

function nodes(tree, predicate, found = []) {
  if (Array.isArray(tree)) tree.forEach(node => nodes(node, predicate, found));
  else if (tree && typeof tree === "object") {
    if (predicate(tree)) found.push(tree);
    nodes(tree.children, predicate, found);
  }
  return found;
}

function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (tree == null || typeof tree === "boolean") return "";
  return typeof tree === "object" ? text(tree.children) : String(tree);
}

const accountA = "aaaaaaaaaaaaaaaaaaaaaaaa";
const accountB = "bbbbbbbbbbbbbbbbbbbbbbbb";
function mount(userId = "111111111111111111111111", accountData = [{ _id: accountA, titular: "Titular A", usuario: userId, saldo: 100 }]) {
  const runner = {
    hooks: [], cursor: 0, effects: [],
    render() {
      this.cursor = 0;
      current = this;
      const tree = resolveTree(PixContent({ userId }));
      current = null;
      return tree;
    },
    start() {
      this.render();
      this.effects.splice(0).forEach(effect => effect());
      if (accountData !== null && userId) matching("get", "/bill").at(-1).resolve({ data: accountData });
      return this;
    },
    unmount() { this.hooks.forEach(hook => hook?.cleanup?.()); },
  };
  return runner.start();
}

function reset() { requests = []; notices = []; currentUser = "111111111111111111111111"; }
const flush = () => new Promise(resolve => setImmediate(resolve));
const pix = (id, remetente, destinatario, createdAt, status = "concluido") => ({
  _id: id, remetente, destinatario, createdAt, status, valor: 12.5, descricao: `Descrição ${id}`,
});
const matching = (method, url) => requests.filter(request => request.method === method && request.url === url);
const statement = (id = "111111111111111111111111", index = 0) => matching("get", `/pix/extrato/${id}`)[index];
const recipients = (index = 0) => matching("get", "/pix/destinatarios")[index];
const transfer = (index = 0) => matching("post", "/pix")[index];
const accounts = (index = 0) => matching("get", "/bill")[index];
const select = tree => nodes(tree, node => node.type === "select" && text(node).includes("Selecione um destinatário"))[0];
const accountSelect = tree => nodes(tree, node => node.type === "select" && text(node).includes("Selecione uma conta"))[0];
const send = tree => nodes(tree, node => node.type === "button" && text(node).includes("Enviar PIX"))[0];
const submit = runner => nodes(runner.render(), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
function fillTransfer(runner, recipient = "222222222222222222222222", amount = "12.50") {
  const tree = runner.render();
  select(tree).props.onChange({ target: { value: recipient } });
  nodes(tree, node => node.type === "input" && node.props.type === "number")[0].props.onChange({ target: { value: amount } });
  submit(runner);
}

describe("PIX origin account selection", () => {
  const first = { _id: accountA, titular: "Mesmo titular", usuario: "111111111111111111111111", saldo: 100 };
  const second = { _id: accountB, titular: "Mesmo titular", usuario: "111111111111111111111111", saldo: 200 };

  it("should load and automatically select a single account without a selector", async () => {
    reset(); const runner = mount("111111111111111111111111", null);
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
    await flush(); fillTransfer(runner);
    assert.match(text(runner.render()), /Carregando contas/);
    assert.equal(transfer(), undefined);
    accounts().resolve({ data: [first] }); await flush();
    assert.equal(accountSelect(runner.render()), undefined);
    submit(runner);
    assert.deepEqual(transfer().body, { remetente: "111111111111111111111111", destinatario: "222222222222222222222222", valor: 12.5, descricao: "", contaOrigemId: "aaaaaaaaaaaaaaaaaaaaaaaa" });
    runner.unmount();
  });

  it("should require an explicit valid account and block forged selections and duplicate sends", async () => {
    reset(); const runner = mount("111111111111111111111111", [first, second]);
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] }); await flush();
    let tree = runner.render();
    const labels = nodes(tree, node => node.type === "label");
    assert.ok(labels.findIndex(node => text(node).includes("Conta origem")) < labels.findIndex(node => text(node).includes("Destinatário")));
    assert.match(text(accountSelect(tree)), /Selecione uma conta.*Mesmo titular \(aaaaaaaaaaaaaaaaaaaaaaaa\).*Mesmo titular \(bbbbbbbbbbbbbbbbbbbbbbbb\)/);
    assert.equal(accountSelect(tree).props.value, "");
    fillTransfer(runner); assert.equal(send(runner.render()).props.disabled, true); assert.equal(transfer(), undefined);
    accountSelect(runner.render()).props.onChange({ target: { value: "forged-account" } });
    submit(runner); assert.equal(send(runner.render()).props.disabled, true); assert.equal(transfer(), undefined);
    accountSelect(runner.render()).props.onChange({ target: { value: "bbbbbbbbbbbbbbbbbbbbbbbb" } });
    tree = runner.render(); assert.equal(send(tree).props.disabled, false);
    const handler = nodes(tree, node => node.type === "form")[0].props.onSubmit;
    handler({ preventDefault() {} }); handler({ preventDefault() {} });
    assert.equal(matching("post", "/pix").length, 1);
    assert.deepEqual(transfer().body, { remetente: "111111111111111111111111", destinatario: "222222222222222222222222", valor: 12.5, descricao: "", contaOrigemId: "bbbbbbbbbbbbbbbbbbbbbbbb" });
    assert.equal(accountSelect(runner.render()).props.disabled, true);
    transfer().resolve({ data: { mensagem: "PIX enviado" } }); await flush();
    assert.equal(statement("111111111111111111111111", 1).url, "/pix/extrato/111111111111111111111111");
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "success", text: "PIX enviado" }]);
    runner.unmount();
  });

  it("should block transfers when no accounts exist", async () => {
    reset(); const runner = mount("111111111111111111111111", []);
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] }); await flush();
    fillTransfer(runner);
    assert.match(text(runner.render()), /Nenhuma conta disponível para enviar PIX/);
    assert.equal(send(runner.render()).props.disabled, true); assert.equal(transfer(), undefined);
    runner.unmount();
  });

  for (const invalid of [null, {}, [{ titular: "Sem ID", usuario: "111111111111111111111111" }], [{ _id: accountA, titular: " ", usuario: "111111111111111111111111" }], [{ _id: " ", titular: "Nome", usuario: "111111111111111111111111" }], [{ ...first, usuario: undefined }], [first, { ...second, usuario: "222222222222222222222222" }], [first, first]]) {
    it(`should reject malformed account data ${JSON.stringify(invalid)}`, async () => {
      reset(); const runner = mount("111111111111111111111111", null);
      recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
      accounts().resolve({ data: invalid }); await flush();
      fillTransfer(runner); const tree = runner.render();
      assert.match(text(tree), /Não foi possível carregar suas contas para o PIX/);
      assert.doesNotMatch(text(tree), /Nenhuma conta disponível/);
      assert.equal(send(tree).props.disabled, true); assert.equal(transfer(), undefined);
      runner.unmount();
    });
  }

  it("should retry a failed account request without changing recipients or statement", async () => {
    reset(); const runner = mount("111111111111111111111111", null);
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
    statement().resolve({ data: { enviados: [pix("existing", "111111111111111111111111", "b", "2025-01-01")], recebidos: [] } });
    accounts().reject(new Error("network")); await flush();
    let tree = runner.render();
    assert.match(text(tree), /Não foi possível carregar suas contas para o PIX/);
    assert.match(text(tree), /Descrição existing/); assert.match(text(select(tree)), /Beatriz/);
    fillTransfer(runner); assert.equal(transfer(), undefined);
    nodes(runner.render(), node => node.type === "button" && text(node) === "Tentar novamente")[0].props.onClick();
    assert.match(text(runner.render()), /Carregando contas/);
    accounts(1).resolve({ data: [second] }); await flush();
    submit(runner); assert.equal(transfer().body.contaOrigemId, "bbbbbbbbbbbbbbbbbbbbbbbb");
    assert.equal(matching("get", "/pix/destinatarios").length, 1);
    assert.equal(matching("get", "/pix/extrato/111111111111111111111111").length, 1);
    runner.unmount();
  });

  it("should ignore older account requests after a retry starts a newer one", async () => {
    reset(); const runner = mount("111111111111111111111111", null);
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
    accounts().reject(new Error("network")); await flush();
    const retry = nodes(runner.render(), node => node.type === "button" && text(node) === "Tentar novamente")[0].props.onClick;
    retry(); retry();
    accounts(2).resolve({ data: [second] }); await flush();
    accounts(1).resolve({ data: [first] }); await flush();
    fillTransfer(runner);
    assert.equal(transfer().body.contaOrigemId, "bbbbbbbbbbbbbbbbbbbbbbbb");
    runner.unmount();
  });

  for (const outcome of ["success", "failure"]) {
    it(`should ignore an old session account ${outcome}`, async () => {
      reset(); const oldUser = mount("111111111111111111111111", null); oldUser.unmount();
      currentUser = "222222222222222222222222"; const newUser = mount("222222222222222222222222", null);
      recipients(1).resolve({ data: [{ _id: "user-c", nome: "Carla" }] });
      accounts(1).resolve({ data: [{ ...second, usuario: currentUser }, { _id: "cccccccccccccccccccccccc", titular: "Novo titular", usuario: currentUser, saldo: 300 }] }); await flush();
      if (outcome === "success") accounts().resolve({ data: [{ _id: "dddddddddddddddddddddddd", titular: "Titular anterior", usuario: "111111111111111111111111", saldo: 100 }] });
      else accounts().reject({ response: { data: { erro: "Erro privado anterior" } } });
      await flush();
      const tree = newUser.render();
      assert.match(text(accountSelect(tree)), /bbbbbbbbbbbbbbbbbbbbbbbb/);
      assert.doesNotMatch(text(tree), /dddddddddddddddddddddddd|Titular anterior|Erro privado anterior/);
      accountSelect(tree).props.onChange({ target: { value: "dddddddddddddddddddddddd" } });
      fillTransfer(newUser, "user-c"); assert.equal(transfer(), undefined); assert.deepEqual(notices, []);
      accountSelect(newUser.render()).props.onChange({ target: { value: accountB } });
      submit(newUser);
      assert.equal(transfer().body.remetente, currentUser);
      assert.equal(transfer().body.contaOrigemId, accountB);
      newUser.unmount();
    });
  }
});

describe("PIX recipient selection", () => {
  it("should show names, require a choice, and post the chosen identifier only once", async () => {
    reset(); const runner = mount();
    assert.ok(recipients());
    assert.match(text(runner.render()), /Carregando destinatários/);
    submit(runner); assert.equal(transfer(), undefined);
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }, { _id: "user-c", nome: "Carlos" }] }); await flush();
    let tree = runner.render();
    assert.match(text(select(tree)), /Beatriz/); assert.match(text(select(tree)), /Carlos/);
    assert.equal(select(tree).props.value, ""); assert.equal(send(tree).props.disabled, true);
    fillTransfer(runner, "user-c");
    assert.deepEqual(transfer().body, { remetente: "111111111111111111111111", destinatario: "user-c", valor: 12.5, descricao: "", contaOrigemId: "aaaaaaaaaaaaaaaaaaaaaaaa" });
    submit(runner); assert.equal(matching("post", "/pix").length, 1);
    assert.equal(select(runner.render()).props.disabled, true);
    transfer().resolve({ data: { mensagem: "PIX enviado com sucesso" } }); await flush();
    tree = runner.render(); assert.equal(select(tree).props.value, "");
    assert.match(text(tree), /Confira o nome do destinatário/);
    runner.unmount();
  });

  it("should block sending for an empty list", async () => {
    reset(); const runner = mount(); recipients().resolve({ data: [] }); await flush();
    const tree = runner.render();
    assert.match(text(tree), /Nenhum destinatário disponível/); assert.equal(select(tree).props.disabled, true); assert.equal(send(tree).props.disabled, true);
    fillTransfer(runner); assert.equal(transfer(), undefined); runner.unmount();
  });

  for (const invalid of [null, {}, [{ nome: "Sem ID" }], [{ _id: "b", nome: "" }]]) {
    it(`should reject malformed recipient data ${JSON.stringify(invalid)}`, async () => {
      reset(); const runner = mount(); recipients().resolve({ data: invalid }); await flush();
      const tree = runner.render(); assert.match(text(tree), /Não foi possível carregar os destinatários PIX/);
      assert.doesNotMatch(text(tree), /Nenhum destinatário disponível/); assert.equal(send(tree).props.disabled, true);
      fillTransfer(runner); assert.equal(transfer(), undefined); runner.unmount();
    });
  }

  it("should reject a malformed recipient payload with a message without reporting success", async () => {
    reset(); const runner = mount();
    recipients().resolve({ data: { mensagem: "Destinatários carregados", destinatarios: [] } }); await flush();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Não foi possível carregar os destinatários PIX." }]);
    assert.match(text(runner.render()), /Não foi possível carregar os destinatários PIX/);
    runner.unmount();
  });

  it("should retry a failed list without affecting the statement", async () => {
    reset(); const runner = mount();
    statement().resolve({ data: { enviados: [pix("existing", "111111111111111111111111", "b", "2025-01-01")], recebidos: [] } });
    recipients().reject(new Error("network")); await flush();
    let tree = runner.render(); assert.match(text(tree), /Não foi possível carregar os destinatários PIX/);
    assert.match(text(tree), /Descrição existing/); assert.equal(send(tree).props.disabled, true);
    nodes(tree, node => node.type === "button" && text(node) === "Tentar novamente")[0].props.onClick();
    tree = runner.render(); assert.match(text(tree), /Carregando destinatários/); assert.doesNotMatch(text(tree), /Não foi possível carregar os destinatários PIX/);
    recipients(1).resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] }); await flush();
    assert.match(text(select(runner.render())), /Beatriz/); fillTransfer(runner); assert.ok(transfer()); runner.unmount();
  });

  it("should block forged choices, self transfers and invalid amounts", async () => {
    reset(); const runner = mount();
    recipients().resolve({ data: [{ _id: "111111111111111111111111", nome: "Eu" }, { _id: "222222222222222222222222", nome: "Beatriz" }] }); await flush();
    assert.doesNotMatch(text(select(runner.render())), /Eu/);
    for (const [id, amount] of [["111111111111111111111111", "10"], ["forged", "10"], ["222222222222222222222222", "0"], ["222222222222222222222222", "-1"], ["222222222222222222222222", "Infinity"], ["222222222222222222222222", ""]]) {
      fillTransfer(runner, id, amount); assert.equal(transfer(), undefined);
    }
    runner.unmount();
  });

  it("should ignore late recipient responses after a session change", async () => {
    reset(); const oldUser = mount("111111111111111111111111"); oldUser.unmount();
    currentUser = "222222222222222222222222"; const newUser = mount("222222222222222222222222");
    recipients(1).resolve({ data: [{ _id: "user-c", nome: "Carla" }] }); await flush();
    recipients().resolve({ data: [{ _id: "user-d", nome: "Dados antigos" }] }); await flush();
    const tree = newUser.render(); assert.match(text(select(tree)), /Carla/); assert.doesNotMatch(text(tree), /Dados antigos/);
    fillTransfer(newUser, "user-d"); assert.equal(transfer(), undefined);
    newUser.unmount();
  });
});

describe("PIX statement", () => {
  it("should display both directions and sort valid timestamps before invalid or missing dates", async () => {
    reset();
    const runner = mount();
    assert.equal(statement().url, "/pix/extrato/111111111111111111111111");
    assert.match(text(runner.render()), /Carregando/);
    statement().resolve({ data: {
      enviados: [pix("old", "111111111111111111111111", "recipient", "2024-01-01T12:00:00Z"), Object.assign(pix("missing", "111111111111111111111111", "other", undefined), { descricao: null })],
      recebidos: [pix("new", "sender", "111111111111111111111111", "2025-03-01T12:00:00Z", "pendente"), pix("bad", "sender-2", "111111111111111111111111", "invalid")],
    } });
    await flush();
    const tree = runner.render();
    const rows = nodes(tree, node => node.type === "tbody")[0].children;
    assert.deepEqual(rows.map(row => text(row)), [
      /Recebido de.*sender.*Descrição new.*pendente.*12,50/,
      /Enviado para.*recipient.*Descrição old.*concluido.*12,50/,
      /Enviado para.*other.*—.*PIX/,
      /Recebido de.*sender-2.*—.*Descrição bad/,
    ].map((pattern, index) => { assert.match(text(rows[index]), pattern); return text(rows[index]); }));
    assert.match(text(rows[0]), /2025/);
    runner.unmount();
  });

  for (const invalid of [{}, { enviados: [] }, { recebidos: [] }, { enviados: [], recebidos: null }, [], null]) {
    it(`should show an error for invalid contract ${JSON.stringify(invalid)}`, async () => {
      reset();
      const runner = mount();
      statement().resolve({ data: invalid });
      await flush();
      assert.match(text(runner.render()), /Não foi possível carregar o extrato PIX/);
      assert.doesNotMatch(text(runner.render()), /Nenhuma transferência PIX encontrada/);
      runner.unmount();
    });
  }

  it("should reject a malformed statement with a message without reporting success", async () => {
    reset(); const runner = mount();
    statement().resolve({ data: { mensagem: "Extrato carregado", enviados: [] } }); await flush();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Não foi possível carregar o extrato PIX." }]);
    assert.match(text(runner.render()), /Não foi possível carregar o extrato PIX/);
    runner.unmount();
  });

  it("should report a valid statement message literally", async () => {
    reset(); const runner = mount();
    statement().resolve({ data: { mensagem: "  Extrato carregado  ", enviados: [], recebidos: [] } }); await flush();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "success", text: "  Extrato carregado  " }]);
    runner.unmount();
  });

  it("should recover from a request error and show an empty statement on retry", async () => {
    reset();
    const runner = mount();
    statement().reject(new Error("network failure"));
    await flush();
    let tree = runner.render();
    assert.match(text(tree), /Não foi possível carregar o extrato PIX/);
    nodes(tree, node => node.type === "button" && text(node) === "Tentar novamente")[0].props.onClick();
    tree = runner.render();
    assert.match(text(tree), /Carregando/);
    assert.doesNotMatch(text(tree), /Não foi possível carregar o extrato PIX/);
    statement("111111111111111111111111", 1).resolve({ data: { enviados: [], recebidos: [] } });
    await flush();
    assert.match(text(runner.render()), /Nenhuma transferência PIX encontrada/);
    runner.unmount();
  });

  it("should refresh the statement on demand without sending a PIX", async () => {
    reset();
    const runner = mount();
    statement().resolve({ data: { enviados: [pix("before-refresh", "111111111111111111111111", "recipient", "2025-01-01")], recebidos: [] } });
    await flush();
    let tree = runner.render();
    assert.match(text(tree), /Descrição before-refresh/);
    nodes(tree, node => node.type === "button" && text(node) === "Atualizar")[0].props.onClick();
    assert.equal(matching("get", "/pix/extrato/111111111111111111111111").length, 2);
    tree = runner.render();
    assert.match(text(tree), /Carregando/);
    assert.equal(requests.filter(request => request.method === "post").length, 0);
    statement("111111111111111111111111", 1).resolve({ data: { enviados: [], recebidos: [pix("after-refresh", "sender", "111111111111111111111111", "2025-02-01")] } });
    await flush();
    assert.match(text(runner.render()), /Descrição after-refresh/);
    runner.unmount();
  });

  it("should keep the statement visible when sending fails", async () => {
    reset();
    const runner = mount();
    statement().resolve({ data: { enviados: [pix("existing", "111111111111111111111111", "recipient", "2025-01-01")], recebidos: [] } });
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
    await flush();
    fillTransfer(runner);
    transfer().reject(new Error("transfer failed"));
    await flush();
    const tree = runner.render();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente." }]);
    assert.match(text(tree), /Descrição existing/);
    assert.doesNotMatch(text(tree), /Não foi possível carregar o extrato PIX/);
    runner.unmount();
  });

  for (const [label, error, expected] of [
    ["network", new Error("network"), "Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente."],
    ["HTTP 400", { response: { status: 400, data: { erro: "  Saldo insuficiente  " } } }, "  Saldo insuficiente  "],
    ["HTTP 502", { response: { status: 502, data: { message: "Bad gateway" } } }, "Bad gateway"],
    ["empty message", { response: { status: 500, data: { erro: " " } } }, "Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente."],
  ]) {
    it(`should show inline balance guidance and preserve the ${label} popup message`, async () => {
      reset(); const runner = mount();
      recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] }); await flush();
      fillTransfer(runner); transfer().reject(error); await flush();
      const tree = runner.render();
      assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: expected }]);
      assert.ok(nodes(tree, node => node.props?.role === "alert" && text(node) === "Confira os saldos antes de tentar novamente.").length);
      assert.equal(send(tree).props.disabled, false);
      submit(runner); assert.equal(matching("post", "/pix").length, 2);
      assert.match(text(runner.render()), /Confira os saldos antes de tentar novamente/);
      transfer(1).resolve({ data: { mensagem: "Pix concluído" } }); await flush();
      assert.doesNotMatch(text(runner.render()), /Confira os saldos antes de tentar novamente/);
      runner.unmount();
    });
  }

  it("should refresh after a successful transfer and ignore an older request", async () => {
    reset();
    const runner = mount();
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
    await flush();
    fillTransfer(runner);
    assert.ok(transfer());
    transfer().resolve({ data: { mensagem: "PIX enviado com sucesso" } });
    await flush();
    assert.ok(statement("111111111111111111111111", 1));
    statement("111111111111111111111111", 1).resolve({ data: { enviados: [pix("fresh", "111111111111111111111111", "recipient", "2025-01-01")], recebidos: [] } });
    await flush();
    statement().resolve({ data: { enviados: [pix("stale", "111111111111111111111111", "recipient", "2024-01-01")], recebidos: [] } });
    await flush();
    const tree = runner.render();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "success", text: "PIX enviado com sucesso" }]);
    assert.match(text(tree), /Descrição fresh/);
    assert.doesNotMatch(text(tree), /Descrição stale/);
    runner.unmount();
  });

  it("should preserve the transfer result when the statement refresh fails", async () => {
    reset(); const runner = mount();
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
    statement().resolve({ data: { enviados: [], recebidos: [] } }); await flush();
    fillTransfer(runner);
    transfer().resolve({ data: { mensagem: "PIX enviado com sucesso" } }); await flush();
    statement("111111111111111111111111", 1).reject(new Error("refresh failure")); await flush();
    const output = text(runner.render());
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [
      { kind: "success", text: "PIX enviado com sucesso" },
      { kind: "error", text: "Não foi possível carregar o extrato PIX." },
    ]);
    assert.match(output, /Não foi possível carregar o extrato PIX/);
    runner.unmount();
  });

  it("should isolate user changes and ignore old user responses", async () => {
    reset();
    assert.equal(PixPage().key, "111111111111111111111111");
    const oldUser = mount("111111111111111111111111");
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] });
    await flush();
    fillTransfer(oldUser);
    oldUser.unmount();
    currentUser = "222222222222222222222222";
    assert.equal(PixPage().key, "222222222222222222222222");
    const newUser = mount("222222222222222222222222");
    statement("222222222222222222222222").resolve({ data: { enviados: [], recebidos: [pix("new-user", "sender", "222222222222222222222222", "2025-01-01")] } });
    recipients(1).resolve({ data: [{ _id: "user-c", nome: "Carla" }] });
    await flush();
    statement().resolve({ data: { enviados: [pix("old-user", "111111111111111111111111", "recipient", "2024-01-01")], recebidos: [] } });
    transfer().resolve({ data: { mensagem: "PIX enviado com sucesso" } });
    await flush();
    assert.equal(requests.length, 7);
    assert.match(text(newUser.render()), /Descrição new-user/);
    assert.doesNotMatch(text(newUser.render()), /Descrição old-user|PIX enviado com sucesso/);
    assert.deepEqual(notices, []);
    oldUser.unmount();
    newUser.unmount();
  });

  it("should ignore a failed transfer after unmount and a user change", async () => {
    reset(); const oldUser = mount("111111111111111111111111");
    recipients().resolve({ data: [{ _id: "222222222222222222222222", nome: "Beatriz" }] }); await flush();
    fillTransfer(oldUser); oldUser.unmount();
    currentUser = "222222222222222222222222"; const newUser = mount("222222222222222222222222");
    recipients(1).resolve({ data: [{ _id: "user-c", nome: "Carla" }] });
    statement("222222222222222222222222").resolve({ data: { enviados: [], recebidos: [] } }); await flush();
    transfer().reject({ response: { data: { message: "Erro privado anterior" } } }); await flush();
    assert.doesNotMatch(text(newUser.render()), /Erro privado anterior/);
    assert.deepEqual(notices, []);
    assert.equal(matching("get", "/pix/extrato/222222222222222222222222").length, 1);
    newUser.unmount();
  });

  it("should not request a statement without a user identifier", () => {
    reset();
    const runner = mount("");
    assert.equal(requests.length, 0);
    assert.match(text(runner.render()), /Não foi possível identificar o usuário logado para consultar o extrato/);
    runner.unmount();
  });
});
