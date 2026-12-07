import assert from "node:assert/strict";
import test from "node:test";

const { isGoTrueUserAlreadyExists } = await import("../lib/gotrueAuthError.ts");

test("user_already_exists is detected by GoTrue error code", () => {
  assert.equal(
    isGoTrueUserAlreadyExists({
      code: "user_already_exists",
      status: 422,
      message: "A user with this email address has already been registered",
    }),
    true
  );
  assert.equal(
    isGoTrueUserAlreadyExists({
      error_code: "user_already_exists",
      status: 422,
      message: "email address already in use",
    }),
    true
  );
  assert.equal(
    isGoTrueUserAlreadyExists({ message: "User already registered", status: 422 }),
    true
  );
  assert.equal(
    isGoTrueUserAlreadyExists({
      message: "Unable to validate email address: invalid format",
      status: 422,
      code: "validation_failed",
    }),
    false
  );
  assert.equal(isGoTrueUserAlreadyExists(null), false);
});
