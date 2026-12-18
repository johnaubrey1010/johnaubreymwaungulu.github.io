import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { startAccount } from "../editor/netlify-login.mjs";

const email = "editor@example.org";
const password = "sample-password";
const settle = () => new Promise(resolve => setImmediate(resolve));

function setup(auth, hash = "", html = '<section id="account"></section>') {
  const {window} = new JSDOM(html, {url:"https://example.org/account" + hash});
  const paths = [];
  startAccount(window, auth, path => paths.push(path));
  const query = selector => window.document.querySelector(selector);
  const enter = (name, value) => {query(`[name="${name}"]`).value = value;};
  const submit = async () => {
    query("form").requestSubmit();
    await settle();
  };
  return {window, query, enter, submit, paths};
}

test("sign-in protects the password and prevents duplicate requests", async () => {
  let release;
  const attempts = [];
  const {query, enter, submit, paths} = setup({
    login(...values) {
      attempts.push(values);
      return new Promise(resolve => {release = resolve;});
    },
  });
  enter("email", email);
  enter("password", password);
  await submit();
  assert.equal(query("[type=submit]").disabled, true);
  await submit();
  assert.deepEqual(attempts, [[email, password]]);
  assert.deepEqual(paths, []);
  release();
  await settle();
  assert.deepEqual(paths, ["/edit"]);
});

test("failed sign-in shows only safe feedback and allows retry", async () => {
  const {enter, submit, query, paths} = setup({
    async login() { throw new Error("private service error"); },
  });
  enter("email", email);
  enter("password", password);
  await submit();
  assert.match(query("[role=status]").textContent, /Unable to sign in/);
  assert.doesNotMatch(query("body").textContent, /private service error/);
  assert.equal(query("[type=submit]").disabled, false);
  assert.deepEqual(paths, []);
});

test("recovery requests preserve the address and return to sign-in", async () => {
  const addresses = [];
  const {enter, submit, query, paths} = setup({
    async requestPasswordRecovery(value) { addresses.push(value); },
  });
  enter("email", email);
  query("button[type=button]").click();
  assert.equal(query("input[type=password]"), null);
  await submit();
  assert.deepEqual(addresses, [email]);
  assert.match(query("[role=status]").textContent, /If your email is registered/);
  assert.equal(query("input[type=email]").value, email);
  assert.ok(query("[autocomplete=current-password]"));
  assert.deepEqual(paths, []);
});

for (const [type, action] of [["invite","acceptInvite"], ["recovery","recoverPassword"]]) {
  test(type + " tokens stay private, require password confirmation and establish a session", async () => {
    const calls = [];
    const {window, enter, query, submit, paths} = setup({
      async [action](...args) { calls.push(args); return {email}; },
      async login(...args) { calls.push(args); },
    }, "#" + type + "_token=secret%2Bvalue");
    assert.equal(window.location.hash, "");
    assert.doesNotMatch(query("body").innerHTML, /secret/);
    enter("password", password);
    enter("repeat", "different-password");
    await submit();
    assert.deepEqual(calls, []);
    assert.match(query("[role=status]").textContent, /same password/);
    enter("repeat", password);
    await submit();
    assert.deepEqual(calls, [["secret+value",password], [email,password]]);
    assert.deepEqual(paths, ["/edit"]);
  });
}

test("confirmation requires an explicit click and pre-fills sign-in", async () => {
  const calls = [];
  const {query, submit, paths} = setup({
    async confirmEmail(token) { calls.push(token); return {email}; },
  }, "#confirmation_token=sample");
  assert.deepEqual(calls, []);
  await submit();
  assert.deepEqual(calls, ["sample"]);
  assert.equal(query("input[type=email]").value, email);
  assert.deepEqual(paths, []);
});

test("sign-out on protected and wrong-account pages waits for Identity", async () => {
  let calls = 0;
  const {query, paths} = setup({
    async getUser() {},
    async logout() { if (++calls === 1) throw Error(); },
  }, "", '<a id="logout" href="/">Sign out</a>');
  query("#logout").click();
  await settle();
  assert.deepEqual(paths, []);
  assert.match(query("#logout").textContent, /Retry/);
  query("#logout").click();
  await settle();
  assert.deepEqual(paths, ["/"]);
});
