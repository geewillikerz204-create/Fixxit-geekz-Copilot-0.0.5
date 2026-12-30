const APPEARANCE_MODES = Object.freeze([
  { id: "default", label: "Default" },
  { id: "neon-geekz", label: "Neon Geekz" },
]);

const MASCOT_SKINS = new Set(["animated", "broski-smiley", "purple-outline"]);

const DEFAULT_SKINS = Object.freeze([
  { id: "default", label: "Default", accent: "#c3a5ff", font: "#f0edf5", muted: "#918c9e", border: "rgba(215,198,246,.1)" },
  { id: "dark-purple", label: "Dark Purple", accent: "#8e44ad", font: "#ead8f6", muted: "#a99ab5", border: "#603a72" },
  { id: "light-purple", label: "Light Purple", accent: "#c8a2ff", font: "#efe4ff", muted: "#b0a1c5", border: "#8e71b6" },
  { id: "violet", label: "Violet", accent: "#8f5cff", font: "#e8ddff", muted: "#aaa0c4", border: "#61469c" },
  { id: "pink", label: "Pink", accent: "#ff5a9e", font: "#ffe1ed", muted: "#c9a0b0", border: "#9b4669" },
  { id: "yellow", label: "Yellow", accent: "#e6c84f", font: "#fff8cc", muted: "#b6ac75", border: "#88782f" },
  { id: "green", label: "Green", accent: "#47c77a", font: "#def8e7", muted: "#92bb9e", border: "#397852" },
  { id: "lime", label: "Lime", accent: "#a6d94d", font: "#f2ffd9", muted: "#a5b886", border: "#718b3c" },
  { id: "teal", label: "Teal", accent: "#35c0b0", font: "#d8faf5", muted: "#8db9b2", border: "#357d78" },
  { id: "blue", label: "Blue", accent: "#4d86ff", font: "#deebff", muted: "#91a8cf", border: "#3d5f9a" },
  { id: "baby-blue", label: "Baby Blue", accent: "#7ac5ff", font: "#e2f4ff", muted: "#9db9d0", border: "#4e829d" },
  { id: "red", label: "Red", accent: "#ff5a5f", font: "#ffe0e0", muted: "#c69a9d", border: "#9c4548" },
  { id: "orange-yellow", label: "Orange Yellow", accent: "#ffaa4d", font: "#fff0d6", muted: "#c6a579", border: "#9a6b32" },
  { id: "brown", label: "Brown", accent: "#a8794e", font: "#f1e2d2", muted: "#baa48d", border: "#75553c" },
  { id: "light-brown", label: "Light Brown", accent: "#d2aa78", font: "#fff0dc", muted: "#bfaa8e", border: "#94734d" },
  { id: "burgundy", label: "Burgundy", accent: "#a8325b", font: "#f6dbe4", muted: "#c19aaa", border: "#71314a" },
  { id: "white", label: "White", accent: "#ffffff", font: "#ffffff", muted: "#c1c6d0", border: "#888c98" },
]);

const NEON_SKINS = Object.freeze([
  { id: "neon-purple", label: "Neon Purple", accent: "#b44dff", font: "#f5e8ff", muted: "#c0a1d4", border: "#6e32a6" },
  { id: "neon-light-purple", label: "Neon Light Purple", accent: "#d6a5ff", font: "#fbf3ff", muted: "#d0b8e4", border: "#9161b7" },
  { id: "neon-violet", label: "Neon Violet", accent: "#9b5cff", font: "#efe4ff", muted: "#b8a2da", border: "#6339a8" },
  { id: "neon-pink", label: "Neon Pink", accent: "#ff39c6", font: "#ffe7f8", muted: "#d2a4c6", border: "#a62b84" },
  { id: "neon-yellow", label: "Neon Yellow", accent: "#fff243", font: "#fffce0", muted: "#d2ca7e", border: "#9c9220" },
  { id: "neon-green", label: "Neon Green", accent: "#00ff83", font: "#e4fff2", muted: "#95d4b1", border: "#168a58" },
  { id: "neon-lime", label: "Neon Lime", accent: "#b5ff00", font: "#f5ffdc", muted: "#bfd67f", border: "#769e16" },
  { id: "neon-teal", label: "Neon Teal", accent: "#00ffd1", font: "#dcfff8", muted: "#8bd4c8", border: "#168a79" },
  { id: "neon-blue", label: "Neon Blue", accent: "#00aaff", font: "#e0f5ff", muted: "#8cc3df", border: "#176c9a" },
  { id: "neon-baby-blue", label: "Neon Baby Blue", accent: "#48dcff", font: "#e6fbff", muted: "#9ed5e4", border: "#287f99" },
  { id: "neon-red", label: "Neon Red", accent: "#ff3158", font: "#ffe5ea", muted: "#d39ba7", border: "#a3223d" },
  { id: "neon-orange-yellow", label: "Neon Orange Yellow", accent: "#ff9a00", font: "#fff2db", muted: "#d2b178", border: "#9b5c09" },
  { id: "neon-brown", label: "Neon Brown", accent: "#d28a3c", font: "#fff0dc", muted: "#c7a781", border: "#805221" },
  { id: "neon-light-brown", label: "Neon Light Brown", accent: "#f0c078", font: "#fff7e9", muted: "#d7c09d", border: "#a17c43" },
  { id: "neon-burgundy", label: "Neon Burgundy", accent: "#ff2d79", font: "#ffe4ee", muted: "#d6a0b4", border: "#a51e50" },
  { id: "neon-white", label: "Neon White", accent: "#ffffff", font: "#ffffff", muted: "#d0d5df", border: "#8a91a1" },
  { id: "neon-rainbow", label: "Neon Rainbow", accent: "#b44dff", font: "#f5e8ff", muted: "#c0a1d4", border: "#6e32a6" },
]);

const SKINS_BY_MODE = Object.freeze({
  default: DEFAULT_SKINS,
  "neon-geekz": NEON_SKINS,
});

function getAppearanceOptions() {
  return {
    modes: APPEARANCE_MODES,
    skins: Object.fromEntries(
      Object.entries(SKINS_BY_MODE).map(([mode, skins]) => [
        mode,
        skins.map(({ id, label }) => ({ id, label })),
      ]),
    ),
    mascotSkins: [
      { id: "animated", label: "Animated Broski" },
      { id: "broski-smiley", label: "Broski AI Smiley" },
      { id: "purple-outline", label: "Purple Outline" },
    ],
  };
}

function normalizeAppearance(theme, colorSkin, mascotSkin) {
  if (!Object.hasOwn(SKINS_BY_MODE, theme)) {
    throw new Error("Choose a supported appearance mode.");
  }
  const selected = SKINS_BY_MODE[theme].find((skin) => skin.id === colorSkin);
  if (!selected) {
    throw new Error("Choose a color skin available in the selected appearance mode.");
  }
  if (!MASCOT_SKINS.has(mascotSkin)) {
    throw new Error("Choose a supported Broski mascot skin.");
  }
  return { theme, colorSkin, mascotSkin };
}

function contrastFor(hex) {
  const [red, green, blue] = hex.match(/[a-f\d]{2}/gi).map((value) => parseInt(value, 16) / 255);
  const luminance = [red, green, blue]
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / 0.05;
  return darkContrast > whiteContrast ? "#18121f" : "#ffffff";
}

function publicAppearance(settings) {
  const theme = Object.hasOwn(SKINS_BY_MODE, settings?.theme) ? settings.theme : "default";
  const selected = SKINS_BY_MODE[theme].find((skin) => skin.id === settings?.colorSkin)
    || SKINS_BY_MODE[theme][0];
  return {
    theme,
    colorSkin: selected.id,
    mascotSkin: MASCOT_SKINS.has(settings?.mascotSkin) ? settings.mascotSkin : "animated",
    accent: selected.accent,
    font: selected.font,
    muted: selected.muted,
    border: selected.border,
    contrast: contrastFor(selected.accent),
  };
}

module.exports = {
  getAppearanceOptions,
  normalizeAppearance,
  publicAppearance,
};
