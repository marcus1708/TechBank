const { before, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const esbuild = require("esbuild");

let pages, current, requests, notices, auth;
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const mocks = {
  react: {
    createContext: value => ({ value }),
    useContext: () => notice => notices.push(notice),
    useLayoutEffect(effect, deps) { return mocks.react.useEffect(effect, deps); },
    useState(initial) {
      const runner = current, index = runner.cursor++;
      if (!(index in runner.hooks)) runner.hooks[index] = typeof initial === "function" ? initial() : initial;
      return [runner.hooks[index], value => { runner.hooks[index] = typeof value === "function" ? value(runner.hooks[index]) : value; }];
    },
    useRef(initial) {
      const runner = current, index = runner.cursor++;
      if (!(index in runner.hooks)) runner.hooks[index] = { current: initial };
      return runner.hooks[index];
    },
    useEffect(effect, deps) {
      const runner = current, index = runner.cursor++, old = runner.hooks[index];
      if (!old || !deps || deps.some((value, i) => !Object.is(value, old.deps[i]))) {
        runner.effects.push(() => { old?.cleanup?.(); runner.hooks[index] = { deps, cleanup: effect() }; });
      }
    },
  },
  jsx: { Fragment: Symbol("Fragment"), jsx: (type, props, key) => ({ type, props: props || {}, key }), jsxs: (type, props, key) => ({ type, props: props || {}, key }) },
  router: new Proxy({ useLocation: () => ({ pathname: "/poupanca" }), useNavigate: () => () => {} }, { get: (target, name) => target[name] || name }),
  icons: new Proxy({}, { get: (_, name) => name }),
  auth: { useAuth: () => auth },
  api: Object.fromEntries(["get", "post"].map(method => [method, (url, body) => { const request = { method, url, body, ...deferred() }; requests.push(request); return request.promise; }])),
};
before(async () => {
  globalThis.__cofrinhoMocks = mocks;
  const source = fs.readFileSync(path.join(__dirname, "../src/App.tsx"), "utf8");
  const names = { react: "react", "react/jsx-runtime": "jsx", "react-router-dom": "router", "lucide-react": "icons", "./contexts/AuthContext": "auth", "./services/api": "api" };
  const result = await esbuild.build({
    stdin: { contents: `${source}\nexport { CofrinhoPage, CofrinhoContent, AppRoutes, Protected, UserScoped, Shell };`, loader: "tsx", resolveDir: path.join(__dirname, "../src") },
    bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
    plugins: [{ name: "cofrinho-mocks", setup(build) {
      build.onResolve({ filter: /.*/ }, args => {
        if (names[args.path]) return { path: names[args.path], namespace: "mock" };
        if (args.path.endsWith(".css")) return { path: "css", namespace: "mock" };
        throw new Error(`Unexpected import: ${args.path}`);
      });
      build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: args.path === "css" ? "" : `module.exports = globalThis.__cofrinhoMocks.${args.path};`, loader: "js" }));
    } }],
  });
  const loaded = new Module("cofrinho-test-bundle", module);
  loaded.filename = path.join(__dirname, "cofrinho-test-bundle.cjs"); loaded.paths = module.paths;
  loaded._compile(result.outputFiles[0].text, loaded.filename); pages = loaded.exports;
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
  else if (tree && typeof tree === "object") { if (predicate(tree)) found.push(tree); nodes(tree.children, predicate, found); }
  return found;
}
function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (tree == null || typeof tree === "boolean") return "";
  return typeof tree === "object" ? text(tree.children) : String(tree);
}
function mount(userId = "user-a") {
  const runner = {
    hooks: [], cursor: 0, effects: [],
    render() { this.cursor = 0; current = this; const tree = resolveTree(pages.CofrinhoContent({ userId })); current = null; return tree; },
    commit() { this.render(); this.effects.splice(0).forEach(effect => effect()); return this; },
    unmount() { this.hooks.forEach(hook => hook?.cleanup?.()); },
  };
  return runner.commit();
}
function reset(id = "user-a") { requests = []; notices = []; auth = { token: "token-a", usuarioLogado: id ? { _id: id, nome: id } : null }; }
const flush = () => new Promise(resolve => setImmediate(resolve));
const matching = (method, url) => requests.filter(r => r.method === method && r.url === url);
const get = (url, index = 0) => matching("get", url)[index];
const post = (kind, index = 0) => matching("post", `/poupanca/${kind}`)[index];
const account = (id = "account-a", owner = "user-a", saldo = 100) => ({ _id: id, titular: "Titular", usuario: owner, saldo });
const movement = (id, tipo, conta, valor, createdAt = "2025-01-02T12:00:00Z") => ({ _id: id, tipo, conta, valor, createdAt });
const ready = async (accounts = [account()], data = { saldo: 0, movimentacoes: [] }) => {
  reset(); const runner = mount(); get("/poupanca").resolve({ data }); get("/bill").resolve({ data: accounts }); await flush(); return runner;
};
const button = (tree, label) => nodes(tree, node => node.type === "button" && text(node).includes(label))[0];
const input = tree => nodes(tree, node => node.type === "input" && node.props.type === "number")[0];
const select = tree => nodes(tree, node => node.type === "select")[0];
const change = (node, value) => node.props.onChange({ target: { value } });

describe("Tech Cofrinho route and data", () => {
  it("should expose a protected user-scoped route and sidebar link", () => {
    reset();
    const route = pages.AppRoutes().props.children.find(item => item.props.path === "/poupanca");
    assert.equal(route.props.element.type, pages.Protected);
    assert.equal(route.props.element.props.children.props.children.type, pages.UserScoped);
    current = { hooks: [], cursor: 0, effects: [] };
    const shell = pages.Shell({ children: null }); current = null;
    const links = nodes(resolveTree(shell), node => node.props?.to === "/poupanca");
    assert.equal(links.length, 1); assert.match(text(links[0]), /Tech Cofrinho/);
    assert.equal(pages.CofrinhoPage().key, "user-a");
  });
  it("should display the balance, movements and account without yield", async () => {
    const runner = await ready([account()], { saldo: 123.45, movimentacoes: [movement("m1", "guardar", "account-a", 125), movement("m2", "resgatar", "account-a", 1.55, "invalid")] });
    const tree = runner.render(), output = text(tree);
    assert.match(output, /123,45/); assert.match(output, /Guardado.*account-a.*125,00/); assert.match(output, /Resgatado.*account-a.*—.*1,55/);
    assert.match(output, /não gera rendimento/); assert.match(output, /SIMULAÇÃO · SEM RENDIMENTO/); assert.equal(select(tree), undefined); runner.unmount();
  });
  it("should show loading and an empty history", async () => {
    reset(); const runner = mount(); assert.match(text(runner.render()), /Carregando/);
    get("/poupanca").resolve({ data: { saldo: 0, movimentacoes: [] } }); get("/bill").resolve({ data: [account()] }); await flush();
    assert.match(text(runner.render()), /Nenhuma movimentação no cofrinho/); runner.unmount();
  });
  it("should block requests when the session has no identifier", () => {
    reset(null); const runner = mount(""); assert.equal(requests.length, 0); assert.match(text(runner.render()), /identificar o usuário/); runner.unmount();
  });
  for (const invalid of [null, {}, { saldo: "1", movimentacoes: [] }, { saldo: 1, movimentacoes: [{}] }, { saldo: 1, movimentacoes: [movement("x", "invalid", "a", 1)] }]) {
    it(`should reject invalid cofrinho response ${JSON.stringify(invalid)}`, async () => {
      reset(); const runner = mount(); get("/poupanca").resolve({ data: invalid }); get("/bill").resolve({ data: [account()] }); await flush();
      assert.match(text(runner.render()), /Não foi possível carregar o Tech Cofrinho/); assert.doesNotMatch(text(runner.render()), /Nenhuma movimentação/); runner.unmount();
    });
  }
  it("should ignore account and cofrinho responses from a previous session", async () => {
    reset(); const old = mount(); old.unmount();
    auth = { token: "token-b", usuarioLogado: { _id: "user-b" } }; const fresh = mount("user-b");
    get("/poupanca", 1).resolve({ data: { saldo: 20, movimentacoes: [] } }); get("/bill", 1).resolve({ data: [account("new", "user-b")] }); await flush();
    get("/poupanca").resolve({ data: { saldo: 999, movimentacoes: [movement("old", "guardar", "old-account", 4)] } });
    get("/bill").resolve({ data: [account("old-account")] }); await flush();
    assert.match(text(fresh.render()), /new/); assert.doesNotMatch(text(fresh.render()), /old-account|999,00/); assert.deepEqual(notices, []); fresh.unmount();
  });
  it("should retry after failed requests and ignore older refreshes", async () => {
    reset(); const runner = mount(); get("/poupanca").reject(new Error("network")); get("/bill").reject(new Error("network")); await flush();
    let tree = runner.render(); assert.match(text(tree), /Não foi possível carregar suas contas/); assert.match(text(tree), /Não foi possível carregar o Tech Cofrinho/);
    const retry = nodes(tree, node => node.type === "button" && text(node) === "Tentar novamente"); retry[0].props.onClick(); retry[1].props.onClick(); retry[1].props.onClick();
    get("/bill", 1).resolve({ data: [account()] }); get("/poupanca", 2).resolve({ data: { saldo: 44, movimentacoes: [] } }); await flush();
    get("/poupanca", 1).resolve({ data: { saldo: 999, movimentacoes: [] } }); await flush();
    assert.match(text(runner.render()), /44,00/); assert.doesNotMatch(text(runner.render()), /999,00/); runner.unmount();
  });
});

describe("Tech Cofrinho operations", () => {
  for (const kind of ["guardar", "resgatar"]) {
    it(`should ${kind} once and refresh both account and statement`, async () => {
      const runner = await ready(); change(input(runner.render()), "12.50");
      const tree = runner.render(), action = button(tree, kind === "guardar" ? "Guardar" : "Resgatar");
      action.props.onClick(); action.props.onClick();
      assert.equal(matching("post", `/poupanca/${kind}`).length, 1);
      assert.deepEqual(post(kind).body, { contaId: "account-a", valor: 12.5 });
      assert.equal(input(runner.render()).props.disabled, true); assert.equal(button(runner.render(), "Resgatar").props.disabled, true);
      runner.commit(); assert.equal(matching("get", "/poupanca").length, 1);
      post(kind).resolve({ data: { mensagem: "Operação realizada" } }); await flush();
      assert.deepEqual(notices.map(n => n.text), ["Operação realizada"]);
      assert.equal(matching("get", "/poupanca").length, 2); assert.equal(matching("get", "/bill").length, 2);
      get("/poupanca", 1).resolve({ data: { saldo: 12.5, movimentacoes: [movement("new", kind, "account-a", 12.5)] } }); get("/bill", 1).resolve({ data: [account("account-a", "user-a", 87.5)] }); await flush();
      assert.match(text(runner.render()), /12,50/); assert.match(text(runner.render()), /87,50/); assert.equal(input(runner.render()).props.value, ""); runner.unmount();
    });
  }
  it("should require a valid selected account when several exist", async () => {
    const runner = await ready([account(), account("account-b")]); change(input(runner.render()), "2");
    let tree = runner.render(); assert.match(text(select(tree)), /Selecione uma conta/); assert.equal(button(tree, "Guardar").props.disabled, true);
    change(select(tree), "forged"); button(runner.render(), "Guardar").props.onClick(); assert.equal(post("guardar"), undefined);
    change(select(runner.render()), "account-b"); button(runner.render(), "Guardar").props.onClick(); assert.equal(post("guardar").body.contaId, "account-b"); runner.unmount();
  });
  it("should block operations when the account list is empty", async () => {
    const runner = await ready([]); change(input(runner.render()), "2"); const tree = runner.render();
    assert.match(text(tree), /Nenhuma conta disponível/); assert.equal(button(tree, "Guardar").props.disabled, true); button(tree, "Guardar").props.onClick(); assert.equal(post("guardar"), undefined); runner.unmount();
  });
  for (const accounts of [[account("a", "other")], [{ ...account("a"), usuario: undefined }], [account(), account()], [{ ...account(), saldo: "100" }], null]) {
    it(`should reject malformed or foreign accounts ${JSON.stringify(accounts)}`, async () => {
      const runner = await ready(accounts); change(input(runner.render()), "2");
      assert.match(text(runner.render()), /Não foi possível carregar suas contas/); button(runner.render(), "Guardar").props.onClick(); assert.equal(post("guardar"), undefined); runner.unmount();
    });
  }
  it("should block invalid amounts", async () => {
    const runner = await ready();
    for (const value of ["", "0", "-1", "Infinity", "NaN", "1.001"]) {
      change(input(runner.render()), value); const tree = runner.render(); button(tree, "Guardar").props.onClick(); assert.equal(button(tree, "Guardar").props.disabled, true);
    }
    assert.equal(post("guardar"), undefined); runner.unmount();
  });
  it("should warn of an unconfirmed network result and require refreshed data before retry", async () => {
    const runner = await ready(); change(input(runner.render()), "10"); button(runner.render(), "Guardar").props.onClick(); post("guardar").reject(new Error("network")); await flush();
    assert.match(notices[0].text, /Não foi possível confirmar.*Confira os saldos e o histórico/);
    let tree = runner.render(); assert.equal(button(tree, "Guardar").props.disabled, true);
    get("/poupanca", 1).resolve({ data: { saldo: 10, movimentacoes: [movement("m", "guardar", "account-a", 10)] } }); await flush();
    assert.equal(button(runner.render(), "Guardar").props.disabled, true);
    get("/bill", 1).resolve({ data: [account("account-a", "user-a", 90)] }); await flush();
    tree = runner.render(); assert.match(text(tree), /90,00/); assert.equal(button(tree, "Guardar").props.disabled, false); runner.unmount();
  });
  it("should show the backend error and remain blocked when refresh fails", async () => {
    const runner = await ready(); change(input(runner.render()), "10"); button(runner.render(), "Resgatar").props.onClick();
    post("resgatar").reject({ response: { status: 400, data: { mensagem: "Saldo insuficiente" } } }); await flush();
    get("/poupanca", 1).reject(new Error("network")); get("/bill", 1).resolve({ data: [account()] }); await flush();
    assert.equal(notices[0].text, "Saldo insuficiente"); assert.equal(button(runner.render(), "Resgatar").props.disabled, true); runner.unmount();
  });
  for (const outcome of ["success", "failure"]) {
    it(`should ignore old session operation ${outcome} and old data`, async () => {
      const old = await ready(); change(input(old.render()), "3"); button(old.render(), "Guardar").props.onClick();
      old.unmount(); auth = { token: "token-b", usuarioLogado: { _id: "user-b" } }; const fresh = mount("user-b");
      get("/poupanca", 1).resolve({ data: { saldo: 20, movimentacoes: [] } }); get("/bill", 1).resolve({ data: [account("new", "user-b")] }); await flush();
      if (outcome === "success") post("guardar").resolve({ data: { mensagem: "private old success" } });
      else post("guardar").reject({ response: { data: { mensagem: "private old error" } } });
      await flush(); assert.doesNotMatch(text(fresh.render()), /private old/); assert.deepEqual(notices, []); assert.equal(requests.length, 5); fresh.unmount();
    });
  }
});
