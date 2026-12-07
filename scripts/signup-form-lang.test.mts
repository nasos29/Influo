import assert from "node:assert/strict";
import test from "node:test";

const { resolveSignupFormLang } = await import("../lib/signupFormLang.ts");

test("signup form language follows the page, then a toggle", () => {
  assert.equal(resolveSignupFormLang("en", "/", "el"), "en");
  assert.equal(resolveSignupFormLang("el", "/en", "en"), "el");
  assert.equal(resolveSignupFormLang(undefined, "/en", "el"), "en");
  assert.equal(resolveSignupFormLang(undefined, "/en/directory", "el"), "en");
  assert.equal(resolveSignupFormLang(null, "/", "el"), "el");
  assert.equal(resolveSignupFormLang(undefined, "/", "en"), "en");
  assert.equal(resolveSignupFormLang(undefined, "/", undefined), "el");
});
