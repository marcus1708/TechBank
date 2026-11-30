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
  router: new Proxy({ useLocation: () => ({ pathname: "/boletos" }), useNavigate: () => () => {} }, { get: (target, name) => target[name] || name }),
  icons: new Proxy({}, { get: (_, name) => name }),
  auth: { useAuth: () => auth },
  api: Object.fromEntries(["get", "post"].map(method => [method, (url, body) => { const request = { method, url, body, ...deferred() }; requests.push(request); return request.promise; }])),
};
before(async () => {
  globalThis.__boletoMocks = mocks;
  const source = fs.readFileSync(path.join(__dirname, "../src/App.tsx"), "utf8");
  const names = { react: "react", "react/jsx-runtime": "jsx", "react-router-dom": "router", "lucide-react": "icons", "./contexts/AuthContext": "auth", "./services/api": "api" };
  const result = await esbuild.build({
    stdin: { contents: `${source}\nexport { BoletoPage, BoletoContent, AppRoutes, Protected, UserScoped, Shell };`, loader: "tsx", resolveDir: path.join(__dirname, "../src") },
    bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
    plugins: [{ name: "boleto-mocks", setup(build) {
      build.onResolve({ filter: /.*/ }, args => {
        if (names[args.path]) return { path: names[args.path], namespace: "mock" };
        if (args.path.endsWith(".css")) return { path: "css", namespace: "mock" };
        throw new Error(`Unexpected import: ${args.path}`);
      });
      build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: args.path === "css" ? "" : `module.exports = globalThis.__boletoMocks.${args.path};`, loader: "js" }));
    } }],
  });
  const loaded = new Module("boleto-test-bundle", module);
  loaded.filename = path.join(__dirname, "boleto-test-bundle.cjs"); loaded.paths = module.paths;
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
    render() { this.cursor = 0; current = this; const tree = resolveTree(pages.BoletoContent({ userId })); current = null; return tree; },
    commit() { this.render(); this.effects.splice(0).forEach(effect => effect()); return this; },
    unmount() { this.hooks.forEach(hook => hook?.cleanup?.()); },
  };
  return runner.commit();
}
function reset(id = "user-a") { requests = []; notices = []; auth = { token: "token-a", usuarioLogado: id ? { _id: id, nome: id } : null }; }
const flush = () => new Promise(resolve => setImmediate(resolve));
const matching = (method, url) => requests.filter(r => r.method === method && r.url === url);
const get = (url, index = 0) => matching("get", url)[index];
const post = (action, index = 0) => matching("post", `/boletos/${action}`)[index];
const account = (id = "account-a", owner = "user-a", saldo = 100) => ({ _id: id, titular: "Titular", usuario: owner, saldo });
const code = "1234567890".repeat(4) + "1234";
const otherCode = "9876543210".repeat(4) + "9876";
const validated = (codigo = code) => ({ codigo, valor: 12.5, empresa: "Empresa fictícia", simulado: true });
const payment = (codigo = code, conta = "account-a", id = "payment-a") => ({ ...validated(codigo), _id: id, conta, createdAt: "2025-01-02T12:00:00Z" });
const button = (tree, label) => nodes(tree, node => node.type === "button" && text(node).includes(label))[0];
const input = tree => nodes(tree, node => node.type === "input")[0];
const select = tree => nodes(tree, node => node.type === "select")[0];
const change = (node, value) => node.props.onChange({ target: { value } });
const submit = runner => nodes(runner.render(), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
async function ready(accounts = [account()], history = []) {
  reset(); const runner = mount(); get("/bill").resolve({ data: accounts }); get("/boletos").resolve({ data: history }); await flush(); return runner;
}
async function validate(runner, codigo = code, index = 0) {
  change(input(runner.render()), codigo); submit(runner); post("validar", index).resolve({ data: validated(codigo) }); await flush();
}

describe("Boleto route and simulated history", () => {
  it("should expose a protected user-scoped route and menu", () => {
    reset(); const route = pages.AppRoutes().props.children.find(item => item.props.path === "/boletos");
    assert.equal(route.props.element.type, pages.Protected);
    assert.equal(route.props.element.props.children.props.children.type, pages.UserScoped);
    current = { hooks: [], cursor: 0, effects: [] }; const shell = pages.Shell({ children: null }); current = null;
    assert.match(text(nodes(resolveTree(shell), node => node.props?.to === "/boletos")[0]), /Pagar boleto/);
    assert.equal(pages.BoletoPage().key, "user-a");
  });
  it("should display the simulation warning, account and history", async () => {
    const runner = await ready([account()], [payment()]); const tree = runner.render(), output = text(tree);
    assert.match(output, /não quita um boleto real/); assert.match(output, /apenas o formato e o dígito verificador/);
    assert.match(output, /Não verifica a existência do boleto, o banco ou o beneficiário/); assert.match(output, /não identifica o beneficiário real/);
    assert.match(output, /account-a/); assert.match(output, /Empresa fictícia/); assert.match(output, /12,50/); assert.match(output, new RegExp(code));
    assert.equal(select(tree), undefined); runner.unmount();
  });
  it("should block requests without a user identifier", () => {
    reset(null); const runner = mount(""); assert.equal(requests.length, 0); assert.match(text(runner.render()), /identificar o usuário/); runner.unmount();
  });
  for (const invalid of [null, {}, [account("foreign", "other")], [{ ...account(), usuario: undefined }], [account(), account()], [{ ...account(), saldo: "100" }]]) {
    it(`should reject invalid or foreign account lists ${JSON.stringify(invalid)}`, async () => {
      const runner = await ready(invalid); await validate(runner);
      assert.match(text(runner.render()), /Não foi possível carregar suas contas/);
      button(runner.render(), "Confirmar e pagar").props.onClick(); assert.equal(post("pagar"), undefined); runner.unmount();
    });
  }
  for (const invalid of [null, {}, [{}], [{ ...payment(), simulado: false }], [payment(), payment()]]) {
    it(`should reject malformed history ${JSON.stringify(invalid)}`, async () => {
      const runner = await ready([account()], invalid); await validate(runner);
      assert.match(text(runner.render()), /Não foi possível carregar o histórico/);
      assert.equal(button(runner.render(), "Confirmar e pagar").props.disabled, true); runner.unmount();
    });
  }
  it("should ignore older refresh responses after a newer history request", async () => {
    const runner = await ready(); const refresh = button(runner.render(), "Atualizar").props.onClick;
    refresh(); refresh(); get("/boletos", 2).resolve({ data: [payment(otherCode, "new", "new")] }); await flush();
    get("/boletos", 1).resolve({ data: [payment(code, "stale", "old")] }); await flush();
    assert.match(text(runner.render()), /new/); assert.doesNotMatch(text(runner.render()), /stale/); runner.unmount();
  });
});

describe("Boleto validation and payment", () => {
  it("should reject invalid input locally and handle server validation errors", async () => {
    const runner = await ready();
    for (const invalid of ["", "1".repeat(43), "1".repeat(45), "1".repeat(47), "1".repeat(43) + "x", "1".repeat(43) + " "]) {
      change(input(runner.render()), invalid); submit(runner); assert.match(text(runner.render()), /exatamente 44 dígitos/);
    }
    assert.equal(post("validar"), undefined);
    change(input(runner.render()), code); submit(runner); assert.deepEqual(post("validar").body, { codigo: code });
    post("validar").reject({ response: { status: 400, data: { erro: "Código inválido" } } }); await flush();
    assert.match(text(runner.render()), /Não foi possível validar/); assert.equal(notices[0].text, "Código inválido"); assert.equal(button(runner.render(), "Confirmar e pagar"), undefined); runner.unmount();
  });
  for (const invalid of [null, {}, { ...validated(), codigo: otherCode }, { ...validated(), simulado: false }, { ...validated(), valor: 0 }, { ...validated(), empresa: "" }]) {
    it(`should reject invalid validation response ${JSON.stringify(invalid)}`, async () => {
      const runner = await ready(); change(input(runner.render()), code); submit(runner); post("validar").resolve({ data: invalid }); await flush();
      assert.match(text(runner.render()), /Não foi possível validar/); assert.equal(button(runner.render(), "Confirmar e pagar"), undefined); runner.unmount();
    });
  }
  it("should invalidate an edited code and ignore out-of-order responses", async () => {
    const runner = await ready(); change(input(runner.render()), code); submit(runner);
    change(input(runner.render()), otherCode); submit(runner);
    post("validar", 1).resolve({ data: validated(otherCode) }); await flush();
    post("validar").resolve({ data: validated(code) }); await flush();
    assert.match(text(runner.render()), new RegExp(otherCode)); assert.doesNotMatch(text(runner.render()), new RegExp(code));
    const oldPay = button(runner.render(), "Confirmar e pagar").props.onClick;
    change(input(runner.render()), code); oldPay(); assert.equal(post("pagar"), undefined); assert.equal(button(runner.render(), "Confirmar e pagar"), undefined); runner.unmount();
  });
  it("should auto-select one account, prevent duplicate payment and refresh history and balance", async () => {
    const runner = await ready(); await validate(runner); const handler = button(runner.render(), "Confirmar e pagar").props.onClick;
    handler(); handler(); assert.equal(matching("post", "/boletos/pagar").length, 1);
    assert.deepEqual(post("pagar").body, { codigo: code, contaId: "account-a" }); assert.equal(input(runner.render()).props.disabled, true);
    post("pagar").resolve({ data: { mensagem: "Pagamento simulado", pagamento: payment() } }); await flush();
    assert.equal(notices[0].text, "Pagamento simulado"); assert.equal(input(runner.render()).props.value, "");
    assert.equal(matching("get", "/bill").length, 2); assert.equal(matching("get", "/boletos").length, 2);
    get("/bill", 1).resolve({ data: [account("account-a", "user-a", 87.5)] }); get("/boletos", 1).resolve({ data: [payment()] }); await flush();
    assert.match(text(runner.render()), /87,50/); assert.match(text(runner.render()), /12,50/); handler(); assert.equal(matching("post", "/boletos/pagar").length, 1); runner.unmount();
  });
  it("should require an owned account for multiple or empty accounts", async () => {
    let runner = await ready([account(), account("account-b")]); await validate(runner);
    let tree = runner.render(); assert.equal(button(tree, "Confirmar e pagar").props.disabled, true);
    change(select(tree), "forged"); button(runner.render(), "Confirmar e pagar").props.onClick(); assert.equal(post("pagar"), undefined);
    change(select(runner.render()), "account-b"); button(runner.render(), "Confirmar e pagar").props.onClick(); assert.equal(post("pagar").body.contaId, "account-b"); runner.unmount();
    runner = await ready([]); await validate(runner); tree = runner.render(); assert.match(text(tree), /Nenhuma conta disponível/); assert.equal(button(tree, "Confirmar e pagar").props.disabled, true); runner.unmount();
  });
  for (const failure of [new Error("network"), { response: { status: 500, data: { erro: "Erro interno" } } }, { data: { mensagem: "incompleto" } }]) {
    it(`should treat an uncertain outcome as unconfirmed and reload both sources`, async () => {
      const runner = await ready(); await validate(runner); button(runner.render(), "Confirmar e pagar").props.onClick();
      if (failure.data) post("pagar").resolve(failure); else post("pagar").reject(failure);
      await flush(); assert.equal(notices[0].text, failure.response ? "Erro interno" : "Não foi possível confirmar o pagamento. Confira o saldo e o histórico antes de tentar novamente."); assert.match(text(runner.render()), /Confira o saldo e o histórico/);
      assert.equal(button(runner.render(), "Confirmar e pagar"), undefined);
      get("/bill", 1).resolve({ data: [account()] }); get("/boletos", 1).reject(new Error("network")); await flush();
      change(input(runner.render()), code); submit(runner); post("validar", 1).resolve({ data: validated() }); await flush();
      assert.equal(button(runner.render(), "Confirmar e pagar").props.disabled, true); runner.unmount();
    });
  }
  it("should show a definite backend error and refresh before revalidation", async () => {
    const runner = await ready(); await validate(runner); button(runner.render(), "Confirmar e pagar").props.onClick();
    post("pagar").reject({ response: { status: 400, data: { erro: "Saldo insuficiente" } } }); await flush();
    assert.equal(notices[0].text, "Saldo insuficiente"); assert.equal(button(runner.render(), "Confirmar e pagar"), undefined);
    assert.equal(matching("get", "/bill").length, 2); assert.equal(matching("get", "/boletos").length, 2); runner.unmount();
  });
});

describe("Boleto session privacy", () => {
  for (const outcome of ["success", "failure"]) {
    it(`should ignore previous session payment ${outcome} and pending requests`, async () => {
      const old = await ready(); await validate(old); button(old.render(), "Confirmar e pagar").props.onClick();
      button(old.render(), "Atualizar").props.onClick(); old.unmount();
      auth = { token: "token-b", usuarioLogado: { _id: "user-b" } }; const fresh = mount("user-b");
      get("/bill", 1).resolve({ data: [account("new-account", "user-b")] }); get("/boletos", 2).resolve({ data: [] }); await flush();
      get("/boletos", 1).resolve({ data: [payment(code, "private-account")] });
      if (outcome === "success") post("pagar").resolve({ data: { mensagem: "private success", pagamento: payment() } });
      else post("pagar").reject({ response: { status: 400, data: { erro: "private error" } } });
      await flush(); assert.match(text(fresh.render()), /new-account/); assert.doesNotMatch(text(fresh.render()), /private|account-a/); assert.deepEqual(notices, []);
      assert.equal(matching("get", "/bill").length, 2); fresh.unmount();
    });
  }
  it("should ignore a pending validation from a prior session", async () => {
    const old = await ready(); change(input(old.render()), code); submit(old); old.unmount();
    auth = { token: "token-b", usuarioLogado: { _id: "user-b" } }; const fresh = mount("user-b");
    get("/bill", 1).resolve({ data: [account("new-account", "user-b")] }); get("/boletos", 1).resolve({ data: [] });
    post("validar").resolve({ data: validated() }); await flush();
    assert.equal(input(fresh.render()).props.value, ""); assert.equal(button(fresh.render(), "Confirmar e pagar"), undefined); assert.deepEqual(notices, []); fresh.unmount();
  });
});
