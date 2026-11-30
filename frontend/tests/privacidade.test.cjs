const { before, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const esbuild = require("esbuild");

let pages, realAuth, apiInterceptor, current, requests, auth, notices;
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
        runner.effects.push(() => { old?.cleanup?.(); const cleanup = effect(); runner.hooks[index] = { deps, cleanup }; });
      }
    },
  },
  jsx: { Fragment: Symbol("Fragment"), jsx: (type, props, key) => ({ type, props: props || {}, key }), jsxs: (type, props, key) => ({ type, props: props || {}, key }) },
  router: { useNavigate: () => () => {}, useLocation: () => ({ pathname: "/" }), useParams: () => ({}) },
  icons: new Proxy({}, { get: (_, name) => name }),
  auth: { useAuth: () => auth },
  api: Object.fromEntries(["get", "post", "put", "patch", "delete"].map(method => [method, (url, body) => { const request = { method, url, body, ...deferred() }; requests.push(request); return request.promise; }])),
};
before(async () => {
  globalThis.__privacyMocks = mocks;
  const source = fs.readFileSync(path.join(__dirname, "../src/App.tsx"), "utf8");
  const names = { react: "react", "react/jsx-runtime": "jsx", "react-router-dom": "router", "lucide-react": "icons", "./contexts/AuthContext": "auth", "./services/api": "api" };
  const result = await esbuild.build({
    stdin: { contents: `${source}\nexport { UserScoped, Dashboard, AccountsPage, UsersPage, VirtualCardPage, InvoicePage, MovementPage, AppRoutes, RegisterPage, NoticeDialog, NoticeProvider, apiMessage };`, loader: "tsx", resolveDir: path.join(__dirname, "../src") },
    bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
    plugins: [{ name: "privacy-mocks", setup(build) {
      build.onResolve({ filter: /.*/ }, args => {
        if (names[args.path]) return { path: names[args.path], namespace: "mock" };
        if (args.path.endsWith(".css")) return { path: "css", namespace: "mock" };
        throw new Error(`Unexpected import: ${args.path}`);
      });
      build.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents: args.path === "css" ? "" : `module.exports = globalThis.__privacyMocks.${args.path};`, loader: "js" }));
    } }],
  });
  const loaded = new Module("privacy-test-bundle", module);
  loaded.filename = path.join(__dirname, "privacy-test-bundle.cjs");
  loaded.paths = module.paths;
  loaded._compile(result.outputFiles[0].text, loaded.filename);
  pages = loaded.exports;

  globalThis.__privacyAuthMocks = { react: mocks.react, jsx: mocks.jsx, api: mocks.api, reactDom: { flushSync: callback => callback() } };
  const authImports = { react: "react", "react/jsx-runtime": "jsx", "react-dom": "reactDom", "../services/api": "api" };
  const authBundle = await esbuild.build({
    entryPoints: [path.join(__dirname, "../src/contexts/AuthContext.tsx")],
    bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
    plugins: [{ name: "auth-mocks", setup(build) {
      build.onResolve({ filter: /.*/ }, args => {
        if (args.kind === "entry-point") return;
        if (authImports[args.path]) return { path: authImports[args.path], namespace: "auth-mock" };
        throw new Error(`Unexpected AuthContext import: ${args.path}`);
      });
      build.onLoad({ filter: /.*/, namespace: "auth-mock" }, args => ({ contents: `module.exports = globalThis.__privacyAuthMocks.${args.path};`, loader: "js" }));
    } }],
  });
  const authModule = new Module("privacy-auth-bundle", module);
  authModule.filename = path.join(__dirname, "privacy-auth-bundle.cjs");
  authModule.paths = module.paths;
  authModule._compile(authBundle.outputFiles[0].text, authModule.filename);
  realAuth = authModule.exports;

  globalThis.__privacyAxiosMock = { create: () => ({ interceptors: { request: { use: callback => { apiInterceptor = callback; } } } }) };
  const apiBundle = await esbuild.build({
    entryPoints: [path.join(__dirname, "../src/services/api.ts")],
    bundle: true, write: false, platform: "node", format: "cjs",
    define: { "import.meta.env.VITE_API_URL": '""' },
    plugins: [{ name: "axios-mock", setup(build) {
      build.onResolve({ filter: /^axios$/ }, () => ({ path: "axios", namespace: "axios-mock" }));
      build.onLoad({ filter: /.*/, namespace: "axios-mock" }, () => ({ contents: "module.exports = globalThis.__privacyAxiosMock;", loader: "js" }));
    } }],
  });
  const apiModule = new Module("privacy-api-bundle", module);
  apiModule.filename = path.join(__dirname, "privacy-api-bundle.cjs");
  apiModule.paths = module.paths;
  apiModule._compile(apiBundle.outputFiles[0].text, apiModule.filename);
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
function mount(name) {
  const runner = {
    hooks: [], cursor: 0, effects: [],
    render() { this.cursor = 0; current = this; const tree = resolveTree(pages[name]()); current = null; return tree; },
    commit() { this.render(); this.effects.splice(0).forEach(effect => effect()); return this; },
    unmount() { this.hooks.forEach(hook => hook?.cleanup?.()); },
  };
  return runner.commit();
}
function reset(id = "a", token = "token-a") { requests = []; notices = []; auth = { token, usuarioLogado: id ? { _id: id, nome: id, email: `${id}@example.test` } : null }; }
const flush = () => new Promise(resolve => setImmediate(resolve));
const account = (name, balance) => ({ _id: name, titular: name, saldo: balance });
const user = name => ({ _id: name, nome: name, email: `${name}@example.test` });
const card = (id, owner) => ({ _id: id, usuario: owner, numero: id });

describe("Real AuthContext", () => {
  function setup(t, entries = {}) {
    reset(null, null);
    const previousStorage = globalThis.localStorage, previousWindow = globalThis.window;
    const previousTimeout = globalThis.setTimeout, previousClearTimeout = globalThis.clearTimeout;
    const values = new Map(Object.entries(entries)), listeners = new Set(), timers = new Map();
    let nextTimer = 0;
    const storage = {
      getItem: key => values.has(key) ? values.get(key) : null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key),
    };
    globalThis.localStorage = storage;
    globalThis.window = {
      addEventListener: (type, listener) => { if (type === "storage") listeners.add(listener); },
      removeEventListener: (type, listener) => { if (type === "storage") listeners.delete(listener); },
    };
    globalThis.setTimeout = callback => { const id = ++nextTimer; timers.set(id, callback); return id; };
    globalThis.clearTimeout = id => timers.delete(id);
    const runner = {
      hooks: [], cursor: 0, effects: [],
      render() {
        this.cursor = 0; current = this;
        try { return realAuth.AuthProvider({ children: null }).props.value; }
        finally { current = null; }
      },
      commit() { this.render(); this.effects.splice(0).forEach(effect => effect()); return this; },
      unmount() { this.hooks.forEach(hook => hook?.cleanup?.()); },
    }.commit();
    t.after(() => {
      runner.unmount();
      globalThis.localStorage = previousStorage; globalThis.window = previousWindow;
      globalThis.setTimeout = previousTimeout; globalThis.clearTimeout = previousClearTimeout;
    });
    return {
      runner, storage, values,
      event(key, storageArea = storage) { for (const listener of listeners) listener({ key, storageArea }); },
      runTimers() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(callback => callback()); },
    };
  }
  const response = (id, token = `token-${id}`) => ({ data: { token, usuario: { _id: id, nome: id, email: `${id}@example.test` } } });
  function snapshot(token, usuario) { return JSON.stringify({ token, usuario }); }
  function assertEmpty(runner) {
    const state = runner.render();
    assert.equal(state.token, null); assert.equal(state.usuarioLogado, null);
  }
  function assertSession(runner, storage, id) {
    const state = runner.render(), token = `Bearer token-${id}`;
    assert.equal(state.token, token); assert.equal(state.usuarioLogado.id, id); assert.equal(state.usuarioLogado._id, id);
    const usuario = storage.getItem("usuarioLogado");
    assert.equal(storage.getItem("token"), token);
    assert.deepEqual(JSON.parse(usuario), { id, _id: id, nome: id, email: `${id}@example.test` });
    assert.equal(storage.getItem("authSnapshot"), snapshot(token, usuario));
  }

  it("should authorize API requests only for a matching committed snapshot", t => {
    const { storage } = setup(t);
    const usuario = JSON.stringify({ _id: "a" });
    const authorization = () => apiInterceptor({ headers: {} }).headers.Authorization;
    storage.setItem("token", "token-a"); storage.setItem("usuarioLogado", usuario);
    assert.equal(authorization(), undefined);
    storage.setItem("authSnapshot", "{"); assert.equal(authorization(), undefined);
    storage.setItem("authSnapshot", snapshot("token-b", usuario)); assert.equal(authorization(), undefined);
    storage.setItem("authSnapshot", snapshot("token-a", '{"_id":"b"}')); assert.equal(authorization(), undefined);
    storage.setItem("authSnapshot", snapshot("token-a", usuario)); assert.equal(authorization(), "Bearer token-a");
    storage.setItem("token", "Bearer token-a"); storage.setItem("authSnapshot", snapshot("Bearer token-a", usuario));
    assert.equal(authorization(), "Bearer token-a");
  });

  it("should persist a coherent snapshot and authenticate on login", async t => {
    const { runner, storage } = setup(t); let success;
    const login = runner.render().login("a@example.test", "password", { onSuccess: data => { success = data; } });
    assert.deepEqual({ method: requests[0].method, url: requests[0].url, body: requests[0].body }, { method: "post", url: "/users/login", body: { email: "a@example.test", senha: "password" } });
    const result = response("a"); requests[0].resolve(result);
    assert.equal(await login, result.data); assert.equal(success, result.data); assertSession(runner, storage, "a");
  });

  for (const outcome of ["success", "rejection"]) {
    it(`should reject an obsolete concurrent login ${outcome} without changing the newer session`, async t => {
      const { runner, storage } = setup(t); let oldSuccess = false;
      const old = runner.render().login("a@example.test", "password", { onSuccess: () => { oldSuccess = true; } });
      const obsolete = assert.rejects(old, error => error instanceof realAuth.AuthLoginObsoleteError);
      const newer = runner.render().login("b@example.test", "password");
      requests[1].resolve(response("b")); await newer;
      if (outcome === "success") requests[0].resolve(response("a"));
      else requests[0].reject(new Error("network failure"));
      await obsolete; assert.equal(oldSuccess, false); assertSession(runner, storage, "b");
    });
  }

  it("should reject a pending login when the storage snapshot changes without an event", async t => {
    const { runner, storage } = setup(t);
    const login = runner.render().login("a@example.test", "password");
    const obsolete = assert.rejects(login, error => error instanceof realAuth.AuthLoginObsoleteError);
    storage.setItem("token", "external-token");
    requests[0].resolve(response("a")); await obsolete;
    assertEmpty(runner); assert.equal(storage.getItem("token"), "external-token"); assert.equal(storage.getItem("authSnapshot"), null);
  });

  it("should fail closed for out-of-order and inconsistent storage writes and restore after a coherent commit", t => {
    const { runner, storage, event, runTimers } = setup(t);
    const usuario = JSON.stringify({ _id: "b", email: "b@example.test" }), token = "Bearer token-b";
    storage.setItem("authSnapshot", snapshot(token, usuario)); event("authSnapshot"); assertEmpty(runner); runTimers(); assertEmpty(runner);
    storage.setItem("token", token); event("token"); runTimers(); assertEmpty(runner);
    storage.setItem("usuarioLogado", JSON.stringify({ _id: "other" })); event("usuarioLogado"); runTimers(); assertEmpty(runner);
    storage.setItem("usuarioLogado", usuario); event("usuarioLogado"); assertEmpty(runner); runTimers();
    assert.equal(runner.render().token, token); assert.deepEqual(runner.render().usuarioLogado, JSON.parse(usuario));
  });

  it("should invalidate a session and pending login on a storage event", async t => {
    const { runner, storage, event, runTimers } = setup(t);
    let login = runner.render().login("a@example.test", "password"); requests[0].resolve(response("a")); await login;
    login = runner.render().login("b@example.test", "password");
    const obsolete = assert.rejects(login, error => error instanceof realAuth.AuthLoginObsoleteError);
    storage.removeItem("authSnapshot"); event("authSnapshot"); assertEmpty(runner);
    requests[1].resolve(response("b")); await obsolete; runTimers(); assertEmpty(runner);
  });

  it("should clear storage on logout and prevent a pending login from restoring the session", async t => {
    const { runner, storage } = setup(t);
    let login = runner.render().login("a@example.test", "password"); requests[0].resolve(response("a")); await login;
    login = runner.render().login("b@example.test", "password");
    const obsolete = assert.rejects(login, error => error instanceof realAuth.AuthLoginObsoleteError);
    runner.render().logout(); assertEmpty(runner);
    for (const key of ["token", "usuarioLogado", "authSnapshot"]) assert.equal(storage.getItem(key), null);
    requests[1].resolve(response("b")); await obsolete; assertEmpty(runner);
  });

  it("should restore only valid committed sessions on mount", t => {
    const usuario = JSON.stringify({ _id: "a", email: "a@example.test" }), token = "Bearer token-a";
    const { runner } = setup(t, { token, usuarioLogado: usuario, authSnapshot: snapshot(token, usuario) });
    assert.equal(runner.render().token, token); assert.deepEqual(runner.render().usuarioLogado, JSON.parse(usuario));
  });

  for (const [label, usuario, commit] of [
    ["invalid snapshot JSON", '{"_id":"a"}', "{"],
    ["invalid user JSON", "{", snapshot("token", "{")],
    ["user without ID", '{"email":"a@example.test"}', snapshot("token", '{"email":"a@example.test"}')],
    ["mismatched token", '{"_id":"a"}', snapshot("other", '{"_id":"a"}')],
  ]) {
    it(`should not restore ${label}`, t => {
      const { runner } = setup(t, { token: "token", usuarioLogado: usuario, authSnapshot: commit });
      assertEmpty(runner);
    });
  }
});

describe("API messages and notice queue", () => {
  it("should select the first nonblank message in priority order", () => {
    assert.equal(pages.apiMessage({ mensagem: "  principal  ", erro: "erro", message: "message" }), "  principal  ");
    assert.equal(pages.apiMessage({ mensagem: " \t", erro: "erro", message: "message" }), "erro");
    assert.equal(pages.apiMessage({ mensagem: 42, erro: "", message: "message" }), "message");
  });

  it("should ignore invalid and blank message payloads", () => {
    for (const value of [null, undefined, "message", 0, [], ["message"], {}, { mensagem: "  ", erro: null, message: false }]) {
      assert.equal(pages.apiMessage(value), undefined);
    }
  });

  function provider() {
    const runner = {
      hooks: [], cursor: 0, effects: [],
      render() { this.cursor = 0; current = this; const tree = pages.NoticeProvider({ children: "content" }); current = null; return tree; },
      commit() { const tree = this.render(); this.effects.splice(0).forEach(effect => effect()); return tree; },
    };
    runner.commit();
    return runner;
  }
  const dialog = tree => tree.props.children[1];

  it("should display notices in FIFO order and remove each on close", () => {
    reset(); const runner = provider();
    let tree = runner.render(); assert.equal(dialog(tree), false);
    tree.props.value({ kind: "success", text: "first" });
    tree.props.value({ kind: "error", text: "second" });
    tree = runner.render(); assert.deepEqual(dialog(tree).props.notice, { kind: "success", text: "first" });
    dialog(tree).props.close();
    tree = runner.render(); assert.deepEqual(dialog(tree).props.notice, { kind: "error", text: "second" });
    dialog(tree).props.close(); assert.equal(dialog(runner.render()), false);
  });

  it("should retain only login notices on authentication and clear them on identity change", () => {
    reset(null, null); const runner = provider();
    const enqueue = runner.render().props.value;
    enqueue({ kind: "error", text: "private" });
    enqueue({ kind: "success", text: "login", keepOnLogin: true });
    auth = { token: "token-a", usuarioLogado: { _id: "a" } }; runner.commit();
    let tree = runner.render(); assert.equal(dialog(tree).props.notice.text, "login");
    tree.props.value({ kind: "error", text: "account-a" });
    auth = { token: "token-b", usuarioLogado: { _id: "b" } }; runner.commit();
    assert.equal(dialog(runner.render()), false);
  });
});

describe("User privacy", () => {
  it("should remount protected data when either token or user changes", () => {
    reset(); const key = pages.UserScoped({ children: null }).key;
    auth = { ...auth, token: "token-b" }; assert.notEqual(pages.UserScoped({ children: null }).key, key);
    auth = { ...auth, token: "token-a", usuarioLogado: { _id: "b" } }; assert.notEqual(pages.UserScoped({ children: null }).key, key);
    const routes = pages.AppRoutes().props.children;
    for (const routePath of ["/dashboard", "/list-accounts", "/usuarios", "/cartao-virtual", "/fatura", "/deposit-withdraw/:id", "/pix"]) {
      const route = routes.find(item => item.props.path === routePath);
      assert.equal(route.props.element.props.children.props.children.type, pages.UserScoped);
    }
  });

  for (const [page, dataA, dataB, markerA, markerB] of [
    ["Dashboard", [account("old", 1234)], [account("new", 4567)], "1.234,00", "4.567,00"],
    ["AccountsPage", [account("old-account", 1234)], [account("new-account", 4567)], "old-account", "new-account"],
    ["UsersPage", [user("old-user")], [user("new-user")], "old-user", "new-user"],
    ["VirtualCardPage", [card("old-card", "a")], [card("new-card", "b")], "old-card", "new-card"],
  ]) {
    it(`should isolate ${page} from late results after a user change`, async () => {
      reset(); const old = mount(page); old.unmount();
      auth = { token: "token-b", usuarioLogado: { _id: "b", nome: "b", email: "b@example.test" } };
      const fresh = mount(page);
      requests[1].resolve({ data: dataB }); await flush();
      requests[0].resolve({ data: dataA }); await flush();
      const rendered = text(fresh.render());
      assert.match(rendered, new RegExp(markerB)); assert.doesNotMatch(rendered, new RegExp(markerA));
      fresh.unmount();
    });
  }
  it("should clear movement balance on error and ignore an old session response", async () => {
    reset(); const old = mount("MovementPage"); old.unmount();
    auth = { token: "token-b", usuarioLogado: { _id: "b" } }; const fresh = mount("MovementPage");
    requests[1].resolve({ data: { saldo: 4567 } }); await flush();
    requests[0].resolve({ data: { saldo: 1234 } }); await flush();
    let tree = fresh.render(); assert.match(text(tree), /4.567,00/); assert.doesNotMatch(text(tree), /1.234,00/);
    nodes(tree, node => node.type === "input" && node.props?.placeholder === "0,00")[0].props.onChange({ target: { value: "10" } });
    nodes(fresh.render(), node => node.type === "button" && text(node).includes("Depositar"))[0].props.onClick();
    requests[2].reject({ response: { status: 403 } }); await flush();
    tree = fresh.render(); assert.doesNotMatch(text(tree), /4.567,00/); assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Não foi possível confirmar o depósito. Confira o saldo antes de tentar novamente." }]); fresh.unmount();
  });

  it("should reject cards without a matching owner, including missing user ID", async () => {
    reset(); const runner = mount("VirtualCardPage");
    requests[0].resolve({ data: [card("owned", "a"), card("populated", { _id: "a" }), card("other", "b"), card("no-owner", null), card("empty-owner", {})] });
    await flush(); const output = text(runner.render());
    assert.match(output, /owned/); assert.match(output, /populated/); assert.doesNotMatch(output, /other|no-owner|empty-owner/);
    runner.unmount(); reset(null); const missing = mount("VirtualCardPage"); assert.equal(requests.length, 0); missing.unmount();
  });
  it("should clear account data on an authorization failure and recover on retry", async () => {
    reset(); global.confirm = () => true; const runner = mount("AccountsPage");
    requests[0].resolve({ data: [account("private-account", 100)] }); await flush();
    nodes(runner.render(), node => node.props?.title === "Excluir conta")[0].props.onClick();
    requests[1].reject({ response: { status: 403 } }); await flush();
    let tree = runner.render(); assert.doesNotMatch(text(tree), /private-account/); assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Não foi possível excluir a conta." }]);
    nodes(tree, node => node.type === "button" && text(node) === "Tentar novamente")[0].props.onClick();
    requests[2].resolve({ data: [account("recovered", 1)] }); await flush();
    tree = runner.render(); assert.match(text(tree), /recovered/); assert.doesNotMatch(text(tree), /Não foi possível excluir/); runner.unmount();
  });
  it("should clear card data and ignore an older list after a mutation fails", async () => {
    reset(); const runner = mount("VirtualCardPage");
    requests[0].resolve({ data: [card("secret-card", "a")] }); await flush();
    nodes(runner.render(), node => node.type === "button" && text(node).includes("Bloquear"))[0].props.onClick();
    nodes(runner.render(), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
    requests[2].resolve({ data: {} }); await flush();
    requests[1].reject({ response: { status: 403 } }); await flush();
    requests[3].resolve({ data: [card("stale-card", "a")] }); await flush();
    assert.doesNotMatch(text(runner.render()), /secret-card|stale-card/); runner.unmount();
  });
  it("should ignore stale invoices when switching cards and clear on failure", async () => {
    reset(); const runner = mount("InvoicePage");
    requests[0].resolve({ data: [card("card-a", "a"), card("card-b", "a"), card("unowned", null), card("foreign", "b")] }); requests[1].resolve({ data: [account("account-a", 100)] }); await flush(); runner.commit();
    assert.equal(requests[2].url, "/cartoes/card-a/fatura");
    let tree = runner.render(); assert.doesNotMatch(text(tree), /unowned|foreign/);
    nodes(tree, node => node.type === "select")[0].props.onChange({ target: { value: "card-b" } }); runner.commit();
    assert.equal(requests[3].url, "/cartoes/card-b/fatura");
    requests[3].resolve({ data: { compras: [{ descricao: "new-invoice", valor: 1 }] } }); await flush();
    requests[2].resolve({ data: { compras: [{ descricao: "old-invoice", valor: 2 }] } }); await flush();
    tree = runner.render(); assert.match(text(tree), /new-invoice/); assert.doesNotMatch(text(tree), /old-invoice/);
    nodes(tree, node => node.type === "select")[0].props.onChange({ target: { value: "card-a" } }); runner.commit();
    assert.doesNotMatch(text(runner.render()), /new-invoice/);
    requests[4].reject({ response: { status: 403 } }); await flush();
    assert.doesNotMatch(text(runner.render()), /new-invoice|old-invoice|card-a|card-b/); assert.match(text(runner.render()), /Não foi possível consultar/); runner.unmount();
  });
  it("should invalidate a pending invoice when an authorization error occurs during a purchase", async () => {
    reset(); const runner = mount("InvoicePage");
    requests[0].resolve({ data: [card("card-a", "a")] }); requests[1].resolve({ data: [account("account-a", 100)] }); await flush(); runner.commit();
    nodes(runner.render(), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
    requests[3].reject({ response: { status: 403 } }); await flush();
    requests[2].resolve({ data: { compras: [{ descricao: "stale-secret", valor: 10 }] } }); await flush();
    const output = text(runner.render()); assert.doesNotMatch(output, /stale-secret|Carregando/); assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Não foi possível confirmar o lançamento da compra. Confira a fatura antes de tentar novamente." }]); runner.unmount();
  });
  it("should ignore a completed invoice mutation after changing users", async () => {
    reset(); const old = mount("InvoicePage");
    requests[0].resolve({ data: [card("card-a", "a")] }); requests[1].resolve({ data: [account("account-a", 100)] }); await flush(); old.commit();
    requests[2].resolve({ data: { compras: [{ descricao: "secret", valor: 10 }] } }); await flush();
    nodes(old.render(), node => node.type === "button" && text(node).includes("Pagar fatura"))[0].props.onClick();
    old.unmount(); auth = { token: "token-b", usuarioLogado: { _id: "b" } }; const fresh = mount("InvoicePage");
    requests[4].resolve({ data: [] }); requests[5].resolve({ data: [] }); await flush(); requests[3].resolve({ data: { mensagem: "Solicitação de pagamento" } }); await flush();
    assert.equal(requests.length, 6); assert.doesNotMatch(text(fresh.render()), /secret|account-a|Solicitação de pagamento/); assert.deepEqual(notices, []); fresh.unmount();
  });
});

describe("Invoice payment account selection", () => {
  const payButton = tree => nodes(tree, node => node.type === "button" && text(node).includes("Pagar fatura"))[0];
  const accountSelect = tree => nodes(tree, node => node.type === "select" && text(node).includes("Selecione uma conta"))[0];
  async function readyInvoice(accounts, cards = [card("card-a", "a")]) {
    reset(); const runner = mount("InvoicePage");
    requests[0].resolve({ data: cards }); requests[1].resolve({ data: accounts }); await flush(); runner.commit();
    if (cards.length) { requests[2].resolve({ data: { compras: [{ descricao: "Compra", valor: 10 }] } }); await flush(); }
    return runner;
  }

  for (const operation of ["purchase", "payment"]) {
    for (const outcome of ["success", "failure"]) {
      it(`should block card selection during a ${operation} and release it after ${outcome}`, async () => {
        const runner = await readyInvoice([account("account-a", 100)], [card("card-a", "a"), card("card-b", "a")]);
        const selector = tree => nodes(tree, node => node.type === "select")[0];
        const previousHandler = selector(runner.render()).props.onChange;
        if (operation === "purchase") nodes(runner.render(), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} });
        else payButton(runner.render()).props.onClick();
        previousHandler({ target: { value: "card-b" } });
        let tree = runner.render();
        assert.equal(selector(tree).props.disabled, true);
        assert.equal(selector(tree).props.value, "card-a");
        selector(tree).props.onChange({ target: { value: "card-b" } });
        assert.equal(selector(runner.render()).props.value, "card-a");
        assert.equal(requests.length, 4);
        const message = operation === "purchase" ? "Compra confirmada" : "Pagamento confirmado";
        if (outcome === "success") requests[3].resolve({ data: { mensagem: message } });
        else requests[3].reject({ response: { status: 400, data: { erro: "Erro da operação" } } });
        await flush();
        assert.equal(notices[0].text, outcome === "success" ? message : "Erro da operação");
        if (outcome === "success") {
          assert.equal(requests[4].url, "/cartoes/card-a/fatura");
          tree = runner.render(); assert.equal(selector(tree).props.disabled, false);
          selector(tree).props.onChange({ target: { value: "card-b" } }); runner.commit();
          assert.equal(requests[5].url, "/cartoes/card-b/fatura");
          requests[5].resolve({ data: { compras: [{ descricao: "Fatura atual", valor: 20 }] } }); await flush();
          requests[4].resolve({ data: { compras: [{ descricao: "Fatura antiga", valor: 10 }] } }); await flush();
          assert.match(text(runner.render()), /Fatura atual/);
          assert.doesNotMatch(text(runner.render()), /Fatura antiga/);
        } else {
          assert.match(text(runner.render()), /Não foi possível atualizar a fatura/);
          nodes(runner.render(), node => node.type === "button" && text(node) === "Tentar novamente")[0].props.onClick();
          requests[4].resolve({ data: [card("card-a", "a"), card("card-b", "a")] });
          requests[5].resolve({ data: [account("account-a", 100)] }); await flush(); runner.commit();
          assert.equal(selector(runner.render()).props.disabled, false);
          selector(runner.render()).props.onChange({ target: { value: "card-b" } }); runner.commit();
          assert.equal(selector(runner.render()).props.value, "card-b");
        }
        runner.unmount();
      });
    }
  }

  it("should auto-select the only account and send its id as contaId", async () => {
    const runner = await readyInvoice([account("account-a", 100)]);
    const tree = runner.render(); assert.match(text(tree), /account-a/); assert.equal(accountSelect(tree), undefined);
    payButton(tree).props.onClick();
    assert.equal(requests[3].method, "patch"); assert.equal(requests[3].url, "/cartoes/card-a/pagar-fatura");
    assert.deepEqual(requests[3].body, { contaId: "account-a" }); runner.unmount();
  });

  it("should require an explicit choice when there are multiple accounts", async () => {
    const runner = await readyInvoice([account("account-a", 100), account("account-b", 200)]);
    payButton(runner.render()).props.onClick();
    assert.equal(requests.length, 3, "no payment request without an explicit account");
    accountSelect(runner.render()).props.onChange({ target: { value: "account-b" } }); runner.commit();
    payButton(runner.render()).props.onClick();
    assert.equal(requests[3].url, "/cartoes/card-a/pagar-fatura"); assert.deepEqual(requests[3].body, { contaId: "account-b" }); runner.unmount();
  });

  it("should block payment and inform the user when there are no accounts", async () => {
    const runner = await readyInvoice([]);
    const tree = runner.render();
    assert.match(text(tree), /Nenhuma conta disponível para pagar a fatura/);
    assert.equal(payButton(tree).props.disabled, true);
    payButton(tree).props.onClick();
    assert.equal(requests.length, 3); runner.unmount();
  });

  it("should show the backend erro message and clear invoice data", async () => {
    const runner = await readyInvoice([account("account-a", 1)]);
    payButton(runner.render()).props.onClick();
    requests[3].reject({ response: { status: 400, data: { erro: "Saldo insuficiente" } } }); await flush();
    const tree = runner.render();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Saldo insuficiente" }]); assert.doesNotMatch(text(tree), /Compra|account-a/); runner.unmount();
  });

  it("should fall back to a generic message when the backend error has no usable message", async () => {
    const runner = await readyInvoice([account("account-a", 1)]);
    payButton(runner.render()).props.onClick();
    requests[3].reject({ response: { status: 500, data: { message: "   " } } }); await flush();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Não foi possível confirmar o pagamento. Confira o saldo e a fatura antes de tentar novamente." }]); runner.unmount();
  });

  it("should block payment and show the error when accounts cannot be loaded", async () => {
    reset(); const runner = mount("InvoicePage");
    requests[0].resolve({ data: [card("card-a", "a")] }); requests[1].reject({ response: { status: 500, data: { erro: "Falha ao listar contas" } } }); await flush(); runner.commit();
    const tree = runner.render();
    assert.deepEqual(notices.map(({ kind, text }) => ({ kind, text })), [{ kind: "error", text: "Falha ao listar contas" }]); assert.doesNotMatch(text(tree), /card-a/);
    assert.equal(requests.filter(request => request.method === "patch").length, 0); runner.unmount();
  });
});
