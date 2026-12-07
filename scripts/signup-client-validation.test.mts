import assert from "node:assert/strict";
import test from "node:test";

const { creatorSignupPriceError } = await import("../lib/signupClientValidation.ts");
const { emptyCreatorServicePrices } = await import("../lib/servicePackages.ts");

test("signup price checks run before auth and require a YouTube price when connected", () => {
  const empty = emptyCreatorServicePrices();
  assert.equal(
    creatorSignupPriceError(empty, [{ platform: "Instagram", username: "a" }], "el"),
    "Προσθέστε τουλάχιστον ένα πακέτο με τιμή."
  );

  const connected = [{ platform: "YouTube", username: "@channel", oauth_connected: true }];
  const missingYoutube = emptyCreatorServicePrices();
  missingYoutube.ugc_video = "80";
  assert.match(
    creatorSignupPriceError(missingYoutube, connected, "en") || "",
    /YouTube Video price is required/
  );

  const priced = emptyCreatorServicePrices();
  priced.youtube = "150";
  assert.equal(creatorSignupPriceError(priced, connected, "en"), null);

  const ranged = emptyCreatorServicePrices();
  ranged.youtube = "10-20";
  assert.match(creatorSignupPriceError(ranged, connected, "el") || "", /σταθερή τιμή/);

  const manual = [{ platform: "YouTube", username: "@channel" }];
  const ugcOnly = emptyCreatorServicePrices();
  ugcOnly.ugc_video = "80";
  assert.equal(creatorSignupPriceError(ugcOnly, manual, "en"), null);
});
