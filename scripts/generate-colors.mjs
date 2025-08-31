// generate-colors.mjs
import fs from "fs";
import path from "path";
import chroma from "chroma-js";
import { fileURLToPath } from 'url';

// Replicate __dirname functionality in ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ====================================================================
//  CONFIGURATION
// ====================================================================

const semanticColors = {
  success: "#5fb967", // green
  danger: "#f43325", // red
  warning: "#ffe81a", // yellow
  info: "#20a5f8", // blue
  notice: "#8f2fe9", // purple
  muted: "#8c8c8c" // grey
};

const themeColors = {
  primary: "#8f2fe9",
  secondary: "#671cfd",
  accent: "#f5b800"
};

const wcag_aa_ratio = 5;

// ====================================================================
//  COLOR SCALE GENERATION
// ====================================================================

function adjustColorTo55Lightness(color) {
  const baseColor = chroma(color);
  const [h, s] = baseColor.hsl();
  return chroma.hsl(isNaN(h) ? 0 : h, s, 0.55);
}

function generateProperScale(baseColor) {
  const base = chroma(baseColor);
  // Special handling for grayscale colors
  if (base.get('hsl.s') < 0.05) {
    const lightnessSteps = [82, 75, 67, 62, 55, 46, 37, 28, 18];
    return lightnessSteps.map(lightness => chroma.hsl(0, 0, lightness / 100).hex());
  }

  // For colored hues - work in HSL space for consistent lightness
  const systematicBase = adjustColorTo55Lightness(baseColor);
  const [baseHue, baseSaturation] = systematicBase.hsl();

  // Fixed lightness steps (HSL lightness percentages)
  const lightnessSteps = [82, 75, 67, 62, 55, 46, 37, 28, 18];
  // 500 is always 55%

  return lightnessSteps.map((lightness, index) => {
    const lightnessRatio = lightness / 100;

    // Smart saturation adjustment based on lightness
    let saturationRatio;
    if (lightness > 55) {
      // Light tints: reduce saturation more as we get lighter
      saturationRatio = 0.6 + 0.4 * (1 - (lightness - 55) / 37);
    } else {
      // Dark shades: preserve more saturation initially, then reduce
      saturationRatio = 0.8 - 0.3 * (55 - lightness) / 47;
    }

    const adjustedSaturation = baseSaturation * Math.min(1, saturationRatio);

    // Extra desaturation at extremes for better visual harmony
    const finalSaturation = (lightness >= 88 || lightness <= 15)
      ? adjustedSaturation * 0.7
      : adjustedSaturation;

    return chroma.hsl(isNaN(baseHue) ? 0 : baseHue, finalSaturation, lightnessRatio).hex();
  });
}

// ====================================================================
//  HELPER FUNCTIONS
// ====================================================================

function toShortHex(hex) {
  if (hex.length === 7 && hex[1] === hex[2] && hex[3] === hex[4] && hex[5] === hex[6]) {
    return `#${hex[1]}${hex[3]}${hex[5]}`;
  }
  return hex;
}

function generateStaticPalette(name, color) {
  const scale = generateProperScale(color);
  let colorVars = [];
  let textVars = [];

  scale.forEach((hex, index) => {
    const step = (index + 1) * 100;
    colorVars.push(`  --color-${name}-${step}: ${toShortHex(hex)};`);

    const contrastWithBlack = chroma.contrast(hex, "#000000");
    const textColorVar = contrastWithBlack >= wcag_aa_ratio
      ? "var(--color-text-on-light)"
      : "var(--color-text-on-dark)";
    textVars.push(`  --color-${name}-${step}-text: ${textColorVar};`);
  });

  const formattedName = name.charAt(0).toUpperCase() + name.slice(1);
  return [
    `\n\n  /* --- ${formattedName} Palette --- */`,
    `  --color-${name}: var(--color-${name}-600);`,
    `  --color-${name}-text: var(--color-${name}-600-text);`,
    ...colorVars,
    ...textVars
  ].join("\n");
}

function generateDynamicHslTheme(name, color) {
  // Generate brand tokens first (user's exact color)
  const brandColor = chroma(color);
  const brandContrastWithBlack = chroma.contrast(brandColor, "#000000");
  const brandTextColorVar = brandContrastWithBlack >= wcag_aa_ratio
    ? "var(--color-text-on-light)"
    : "var(--color-text-on-dark)";

  // Generate systematic palette using 55% lightness version
  const systematicBase = adjustColorTo55Lightness(color);
  const scale = generateProperScale(color);
  const [h, s] = systematicBase.hsl();

  let css = [
    `\n\n  /* --- ${name.charAt(0).toUpperCase() + name.slice(1)} Theme --- */`,
    `  /* Brand Colors (User's Exact Color) */`,
    `  --color-${name}-brand: ${toShortHex(brandColor.hex())};`,
    `  --color-${name}-brand-text: ${brandTextColorVar};`,
    ``,
    `  /* Theme Aliases */`,
    `  --color-${name}: var(--color-${name}-600);`,
    `  --color-${name}-text: var(--color-${name}-600-text);`,
    ``,
    `  /* Systematic Palette (55% Lightness Base) */`,
    `  --color-${name}-h: ${isNaN(h) ? 0 : h.toFixed(0)};`,
    `  --color-${name}-s: ${(s * 100).toFixed(0)}%;`
  ].join("\n");

  let lightnessVars = [];
  let colorVars = [];
  let textVars = [];

  scale.forEach((hex, index) => {
    const step = (index + 1) * 100;
    const lightness = (chroma(hex).get("hsl.l") * 100).toFixed(0);
    lightnessVars.push(`  --color-${name}-l-${step}: ${lightness}%;`);
    colorVars.push(`  --color-${name}-${step}: hsl(var(--color-${name}-h) var(--color-${name}-s) var(--color-${name}-l-${step}));`);

    const contrastWithBlack = chroma.contrast(hex, "#000000");
    const textColorVar = contrastWithBlack >= wcag_aa_ratio
      ? "var(--color-text-on-light)"
      : "var(--color-text-on-dark)";
    textVars.push(`  --color-${name}-${step}-text: ${textColorVar};`);
  });

  return [
    css,
    ...lightnessVars,
    ...colorVars,
    ...textVars
  ].join("\n");
}

// ====================================================================
//  SCRIPT EXECUTION
// ====================================================================

try {
  const outputDir = path.join(__dirname, "..", "src", "css", "tokens");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Generate tokens-colors.css (semantic colors with static palettes)
  let colorsCss = [
    "/* AUTO-GENERATED: Contains all foundational color palettes. */",
    "",
    ":root {",
    "  --color-white: #fff;",
    "  --color-white-text: var(--color-text-on-light);",
    "  --color-black: #000;",
    "  --color-black-text: var(--color-text-on-dark);"
  ].join("\n");

  for (const [name, color] of Object.entries(semanticColors)) {
    colorsCss += generateStaticPalette(name, color);
  }

  colorsCss += "\n}\n";
  fs.writeFileSync(path.join(outputDir, "tokens-colors.css"), colorsCss);

  // Generate tokens-theme-base.css (theme colors with dynamic HSL)
  let themeCss = [
    "/* AUTO-GENERATED: Contains dynamic HSL components for theming. */",
    "",
    ":root {"
  ].join("\n");

  for (const [name, color] of Object.entries(themeColors)) {
    themeCss += generateDynamicHslTheme(name, color);
  }

  themeCss += "\n}\n";
  fs.writeFileSync(path.join(outputDir, "tokens-theme-base.css"), themeCss);

  console.log("✅ Color generation successful!");
  console.log("Generated both brand tokens and systematic palettes!");
  // Test output for verification
  console.log("\n🎯 Sample Output:");
  console.log("Brand tokens: --color-primary-brand (user's exact color)");
  console.log("Systematic: --color-primary-500 (55% lightness optimized)");

  const testColors = {
    primary: themeColors.primary,
    secondary: themeColors.secondary,
    accent: themeColors.accent
  };

  for (const [name, color] of Object.entries(testColors)) {
    console.log(`\n${name.toUpperCase()}:`);
    console.log(`  Brand: ${color}`);
    console.log(`  Systematic base (55%): ${adjustColorTo55Lightness(color).hex()}`);
    generateProperScale(color).forEach((hex, i) => {
      console.log(`  ${(i + 1) * 100}: ${hex} (L: ${Math.round(chroma(hex).get('hsl.l') * 100)}%)`);
    });
  }
} catch (error) {
  console.error("❌ Color generation failed:", error);
}
