import postcssImport from "postcss-import";
import autoprefixer from "autoprefixer";
import cssnano from "cssnano";
import postcssBanner from "postcss-banner";
import discardComments from "postcss-discard-comments";
import { readFileSync } from "fs";

const packageJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url))
);

const env = process.env.NODE_ENV || "development";
const isProd = env === "production";

const banner = ` Groundwork Tokens v${packageJson.version} built with ❤️ by John Filipstad`;

/**
 * ✅ Configuration for generating exactly 3 files:
 * 1. dist/groundwork-tokens.css      (unminified, with imports resolved, preserves comments)
 * 2. dist/groundwork-tokens.min.css  (minified, with imports resolved)
 * 3. dist/groundwork-tokens.min.css.map (source map for minified version)
 */
export default {
  map: isProd ? {
    inline: false,
    annotation: true,
    sourcesContent: true,
    sourceRoot: "..",
  } : false, // Only generate source maps for production (minified) build

  plugins: [
    // Always resolve @import statements first
    postcssImport(),

    // Add vendor prefixes
    autoprefixer(),

    // Add banner (simple version for both builds)
    postcssBanner({
      banner: banner,
      important: true,
    }),

    // PRODUCTION ONLY: Minify and remove non-essential comments
    isProd && cssnano({
      preset: [
        "default",
        {
          discardComments: {
            removeAll: false, // Preserve /*! important comments */ (banners)
            removeAllButFirst: false
          },
          calc: false, // Don't optimize calc() expressions
          normalizeWhitespace: true,
          minifySelectors: true,
          minifyFontValues: true,
        },
      ],
    }),
  ].filter(Boolean),
};
