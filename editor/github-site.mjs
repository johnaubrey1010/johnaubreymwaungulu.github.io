// GitHub Pages runs a project site below the account's Pages domain.
// Pin the account and repository independently of their display names.
export const ownerId = 159120203;
export const repositoryId = 1501804461;
// Limit the transition to the two known Pages origins. Never take a GitHub
// account from URL parameters, arbitrary host names or saved editor data.
const requestedLogin = "johnaubreymwaungulu";
export const owner = globalThis.location?.origin === "https://" + requestedLogin + ".github.io"
  ? requestedLogin : "johnaubrey1010";
export const repository = "johnaubreymwaungulu.github.io";
export const repo = owner + "/" + repository;
const host = owner + ".github.io";
export const origin = "https://" + host;
export const siteRoot = repository === host ? "/" : "/" + repository + "/";
export const editorPath = siteRoot + "edit/";
