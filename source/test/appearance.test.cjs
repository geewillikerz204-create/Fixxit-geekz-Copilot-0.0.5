const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  getAppearanceOptions,
  normalizeAppearance,
  publicAppearance,
} = require("../electron/services/appearance.cjs");

test("provides Default and Neon Geekz with the requested color skins", () => {
  const options = getAppearanceOptions();
  assert.deepEqual(options.modes.map(({ id }) => id), ["default", "neon-geekz"]);
  assert.deepEqual(options.mascotSkins.map(({ id }) => id), [
    "animated",
    "broski-smiley",
    "purple-outline",
  ]);
  assert.deepEqual(
    options.skins.default.map(({ id }) => id),
    [
      "default", "dark-purple", "light-purple", "violet", "pink", "yellow", "green",
      "lime", "teal", "blue", "baby-blue", "red", "orange-yellow", "brown",
      "light-brown", "burgundy", "white",
    ],
  );
  assert.deepEqual(
    options.skins["neon-geekz"].map(({ id }) => id),
    [
      "neon-purple", "neon-light-purple", "neon-violet", "neon-pink", "neon-yellow",
      "neon-green", "neon-lime", "neon-teal", "neon-blue", "neon-baby-blue",
      "neon-red", "neon-orange-yellow", "neon-brown", "neon-light-brown",
      "neon-burgundy", "neon-white", "neon-rainbow",
    ],
  );
  assert.deepEqual(normalizeAppearance("default", "dark-purple", "purple-outline"), {
    theme: "default",
    colorSkin: "dark-purple",
    mascotSkin: "purple-outline",
  });
  assert.deepEqual(normalizeAppearance("default", "default", "broski-smiley"), {
    theme: "default",
    colorSkin: "default",
    mascotSkin: "broski-smiley",
  });
  assert.deepEqual(normalizeAppearance("neon-geekz", "neon-rainbow", "animated"), {
    theme: "neon-geekz",
    colorSkin: "neon-rainbow",
    mascotSkin: "animated",
  });
});

test("rejects colors not available in the selected appearance mode", () => {
  assert.throws(
    () => normalizeAppearance("custom", "default", "animated"),
    /supported appearance mode/,
  );
  assert.throws(
    () => normalizeAppearance("default", "neon-rainbow", "animated"),
    /available in the selected appearance mode/,
  );
  assert.throws(
    () => normalizeAppearance("neon-geekz", "neon-purple", "external-file"),
    /supported Broski mascot skin/,
  );
});

test("uses built-in appearance defaults for missing or invalid saved values", () => {
  const appearance = publicAppearance({ theme: "unknown", colorSkin: null, mascotSkin: null });
  assert.deepEqual(
    { theme: appearance.theme, colorSkin: appearance.colorSkin, mascotSkin: appearance.mascotSkin },
    {
      theme: "default",
      colorSkin: "default",
      mascotSkin: "animated",
    },
  );
});

test("chooses readable button text for bright color skins", () => {
  assert.equal(
    publicAppearance({ theme: "default", colorSkin: "white" }).contrast,
    "#18121f",
  );
});
