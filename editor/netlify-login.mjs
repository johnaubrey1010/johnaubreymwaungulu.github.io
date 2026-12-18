import {
  acceptInvite, confirmEmail, getUser, login, logout, recoverPassword, requestPasswordRecovery,
} from "@netlify/identity";

const identity = {acceptInvite, confirmEmail, getUser, login, logout, recoverPassword, requestPasswordRecovery};
const screens = {
  login: ["Edit your portfolio", "Sign in with your invited email address.", "Sign in"],
  forgot: ["Forgot your password?", "Enter your email address to request a reset link.", "Send reset link"],
  invite: ["Set your password", "Choose a unique password with at least 12 characters.", "Accept invitation"],
  recovery: ["Reset your password", "Choose a new password with at least 12 characters.", "Save new password"],
  confirmation: ["Confirm your email", "Confirm this address to continue to sign-in.", "Confirm email"],
};

export function startAccount(win, auth = identity, navigate = path => win.location.replace(path)) {
  const doc = win.document;
  const signOut = doc.getElementById("logout");
  if (signOut) {
    // Resume automatic session renewal while the editor is open.
    void auth.getUser();
    signOut.addEventListener("click", async event => {
      event.preventDefault();
      try {
        await auth.logout();
        navigate("/");
      } catch {
        signOut.textContent = "Sign-out failed. Retry";
      }
    });
    return;
  }

  const account = doc.getElementById("account");
  if (!account) return;
  const params = new URLSearchParams(win.location.hash.slice(1));
  const callback = ["invite", "recovery", "confirmation"].find(type => params.get(type + "_token"));
  // Keep email tokens out of history, DOM, query strings and persistent storage.
  let token = callback && params.get(callback + "_token");
  if (win.location.hash) win.history.replaceState(null, "", win.location.pathname);

  function show(mode, message = "", address = "") {
    const [title, intro, action] = screens[mode];
    const settingPassword = mode === "invite" || mode === "recovery";
    const needsEmail = mode === "login" || mode === "forgot";
    if (needsEmail) token = undefined;
    doc.title = title;
    account.innerHTML = `
      <img alt="" width="48" height="48" src="/assets/mark.svg">
      <h1>${title}</h1><p>${intro}</p>
      <form method="post">
        ${needsEmail ? '<label>Email address<input name="email" autocomplete="username" type="email" required></label>' : ""}
        ${mode === "login" ? '<label>Password<input name="password" type="password" autocomplete="current-password" required></label>' : ""}
        ${settingPassword ? `
          <label>New password<input name="password" type="password" autocomplete="new-password" minlength="12" required></label>
          <label>Repeat password<input name="repeat" type="password" autocomplete="new-password" minlength="12" required></label>` : ""}
        <button class="primary" type="submit">${action}</button>
        <button type="button">${mode === "login" ? "Forgot password?" : "Back to sign in"}</button>
      </form>
      <div role="status" id="feedback" tabindex="-1"></div>
      <a href="/">Back to portfolio</a>`;
    const form = account.querySelector("form");
    const status = account.querySelector("#feedback");
    const email = form.elements.namedItem("email");
    if (email) email.value = address;
    if (message) {
      status.textContent = message;
      status.focus();
    }
    form.querySelector('button[type="button"]').onclick = () => {
      show(mode === "login" ? "forgot" : "login", "", email?.value);
      account.querySelector("input").focus();
    };

    form.onsubmit = async event => {
      event.preventDefault();
      if (form.getAttribute("aria-busy") === "true") return;
      const data = new win.FormData(form);
      const password = data.get("password");
      if (settingPassword && (password.length < 12 || password !== data.get("repeat"))) {
        status.className = "error";
        status.textContent = "Enter the same password of at least 12 characters in both fields.";
        form.elements.namedItem("repeat").focus();
        return;
      }
      form.setAttribute("aria-busy", "true");
      for (const field of form.elements) field.disabled = true;
      status.className = "";
      status.textContent = "Please wait…";
      try {
        if (mode === "forgot") {
          await auth.requestPasswordRecovery(data.get("email"));
          show("login", "If your email is registered, check your inbox for a reset link.", data.get("email"));
          return;
        }
        if (mode === "confirmation") {
          const user = await auth.confirmEmail(token);
          show("login", "Email confirmed. Sign in to continue.", user.email);
          return;
        }
        if (settingPassword) {
          const user = mode === "invite" ? await auth.acceptInvite(token, password)
            : await auth.recoverPassword(token, password);
          // Identity v2.0.1 sets the function's session cookies on login.
          try {
            await auth.login(user.email, password);
          } catch {
            show("login", "Password saved. Sign in to continue.", user.email);
            return;
          }
        } else {
          await auth.login(data.get("email"), password);
        }
        navigate("/edit");
      } catch {
        form.setAttribute("aria-busy", "false");
        for (const field of form.elements) field.disabled = false;
        status.className = "error";
        status.textContent = mode === "login" ? "Unable to sign in. Check your email, password and connection."
          : mode === "forgot" ? "Unable to request a reset link. Check your connection and try again."
          : "Unable to use this link. Check your connection or request a fresh link.";
        status.focus();
      }
    };
  }
  show(callback || "login");
}

if (typeof window !== "undefined") startAccount(window);
