// generate-with-style-dictionary.mjs
import fs from "fs";
import path from "path";
import { fileURLToPath } from 'url';
import StyleDictionary from 'style-dictionary';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Parse CSS custom properties and convert to Style Dictionary token format
 */
function parseCssToStyleDictionaryTokens(cssContent, filename) {
  const lines = cssContent.split('\n');
  const tokens = {};
  let inBlockComment = false;
  let inMediaQuery = false;
  let braceLevel = 0;

  for (let line of lines) {
    const trimmed = line.trim();

    // Handle multi-line comments (but ignore inline comments)
    if (trimmed.includes('/*') && !trimmed.includes('*/')) {
      inBlockComment = true;
      continue;
    }
    if (inBlockComment && trimmed.includes('*/')) {
      inBlockComment = false;
      continue;
    }
    if (inBlockComment) continue;

    // Track media queries and selector blocks
    if (trimmed.includes('@media') || trimmed.includes(':root')) {
      if (trimmed.includes('{')) braceLevel++;
      continue;
    }
    
    if (trimmed === '{') {
      braceLevel++;
      continue;
    }
    
    if (trimmed === '}') {
      braceLevel--;
      continue;
    }

    // Only parse custom properties when inside a selector block
    if (braceLevel === 0) continue;

    // Parse CSS custom properties - improved regex
    const cssVarMatch = trimmed.match(/^--([^:]+):\s*([^;]*);/);
    if (cssVarMatch) {
      const varName = cssVarMatch[1].trim();
      let varValue = cssVarMatch[2].trim();
      
      // Remove inline comments from values
      varValue = varValue.replace(/\s*\/\*.*?\*\/\s*$/, '').trim();
      if (!varValue) continue; // Skip empty values

      // Determine token type based on value and name
      let type = determineTokenType(varName, varValue);

      // Build flat structure with dashes as separators (better for Style Dictionary)
      const tokenKey = varName.replace(/-/g, '-');
      
      tokens[tokenKey] = {
        value: varValue,
        type: type
      };

      // Add description from inline comment if available
      const commentMatch = cssVarMatch[2].match(/\/\*\s*([^*]+?)\s*\*\//);
      if (commentMatch) {
        tokens[tokenKey].description = commentMatch[1].trim();
      }
    }
  }

  return tokens;
}

/**
 * Determine Style Dictionary token type based on name and value
 */
function determineTokenType(varName, varValue) {
  // Color tokens
  if (varName.includes('color') || varName.includes('shadow') && varValue.includes('hsl')) {
    return 'color';
  }
  
  // Font family
  if (varName.includes('font-family')) {
    return 'fontFamily';
  }
  
  // Font size, spacing, dimensions
  if (varName.includes('font-size') || varName.includes('spacing') || 
      varName.includes('border-radius') || varName.includes('border-width') ||
      varName.includes('content-width') || varName.includes('container') ||
      varName.includes('icon-size') || varValue.includes('rem') || 
      varValue.includes('px') || varValue.includes('em')) {
    return 'dimension';
  }
  
  // Font weight
  if (varName.includes('font-weight') || (varName.includes('weight') && /^\d+$/.test(varValue))) {
    return 'fontWeight';
  }
  
  // Duration/timing
  if (varName.includes('duration') || varName.includes('transition') && varValue.includes('ms')) {
    return 'duration';
  }
  
  // Numbers (line-height, scales, z-index)
  if (varName.includes('line-height') || varName.includes('scale') || 
      varName.includes('z-index') || /^\d*\.?\d+$/.test(varValue)) {
    return 'number';
  }
  
  // Box shadow
  if (varName.includes('shadow') || varName.includes('elevation')) {
    return 'shadow';
  }
  
  // Default
  return 'other';
}

/**
 * Parse theme-specific tokens from CSS files
 */
function parseThemeTokens(sourceDir) {
  const lightThemeFile = path.join(sourceDir, 'tokens-light-theme.css');
  const darkThemeFile = path.join(sourceDir, 'tokens-dark-theme.css');
  
  const themeTokens = {
    light: {},
    dark: {}
  };

  // Parse light theme tokens
  if (fs.existsSync(lightThemeFile)) {
    const lightContent = fs.readFileSync(lightThemeFile, 'utf8');
    themeTokens.light = parseCssToStyleDictionaryTokens(lightContent, 'tokens-light-theme.css');
  }

  // Parse dark theme tokens  
  if (fs.existsSync(darkThemeFile)) {
    const darkContent = fs.readFileSync(darkThemeFile, 'utf8');
    themeTokens.dark = parseCssToStyleDictionaryTokens(darkContent, 'tokens-dark-theme.css');
  }

  return themeTokens;
}

/**
 * Generate all formats using Style Dictionary
 */
async function generateWithStyleDictionary() {
  try {
    const sourceDir = path.join(__dirname, "..", "src", "css", "tokens");
    const outputDir = path.join(__dirname, "..", "dist");
    const tempDir = path.join(__dirname, "..", ".temp-tokens");
    
    // Create directories
    [outputDir, tempDir].forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });

    // Get all token files and parse them (including generated ones)
    const tokenFiles = fs.readdirSync(sourceDir).filter(file => 
      file.startsWith('tokens-') && file.endsWith('.css')
    ).sort(); // Sort to ensure consistent order

    let allTokens = {};

    for (const file of tokenFiles) {
      const cssContent = fs.readFileSync(path.join(sourceDir, file), 'utf8');
      const tokens = parseCssToStyleDictionaryTokens(cssContent, file);
      
      // Deep merge tokens
      allTokens = deepMerge(allTokens, tokens);
    }

    // Parse theme-specific tokens separately
    const themeTokens = parseThemeTokens(sourceDir);

    // Write temporary tokens JSON for Style Dictionary
    const tokensJsonPath = path.join(tempDir, 'tokens.json');
    fs.writeFileSync(tokensJsonPath, JSON.stringify(allTokens, null, 2));

    // Write theme-aware tokens JSON
    const themeTokensJsonPath = path.join(tempDir, 'theme-tokens.json');
    fs.writeFileSync(themeTokensJsonPath, JSON.stringify({
      base: allTokens,
      themes: themeTokens
    }, null, 2));

    // Register custom formats for theme-aware outputs
    StyleDictionary.registerFormat({
      name: 'scss/theme-aware',
      format: function(dictionary) {
        const header = `// Do not edit directly, this file was auto-generated.\n\n`;
        let scss = header;
        
        // Generate base SCSS variables
        dictionary.allTokens.forEach(token => {
          scss += `$${token.name}: ${token.value};\n`;
        });
        
        // Add theme mixins if theme tokens exist
        if (Object.keys(themeTokens.dark).length > 0) {
          scss += '\n// Dark theme mixin\n@mixin dark-theme {\n';
          Object.entries(themeTokens.dark).forEach(([name, token]) => {
            scss += `  --${name}: ${token.value};\n`;
          });
          scss += '}\n\n';
          
          // Add media query for dark theme
          scss += '@media (prefers-color-scheme: dark) {\n';
          scss += '  :root:not([data-theme="light"]) {\n';
          scss += '    @include dark-theme;\n';
          scss += '  }\n';
          scss += '}\n\n';
          
          // Add explicit dark theme selector
          scss += ':root[data-theme="dark"] {\n';
          scss += '  @include dark-theme;\n';
          scss += '}\n';
        }
        
        return scss;
      }
    });

    StyleDictionary.registerFormat({
      name: 'json/theme-aware',
      format: function(dictionary) {
        return JSON.stringify({
          base: dictionary.tokens,
          themes: themeTokens
        }, null, 2);
      }
    });

    StyleDictionary.registerFormat({
      name: 'javascript/theme-aware',
      format: function(dictionary) {
        const header = `/**
 * Do not edit directly, this file was auto-generated.
 */

`;
        let js = header;
        
        // Base tokens
        js += '// Base design tokens\n';
        dictionary.allTokens.forEach(token => {
          const camelCase = token.name.replace(/-([a-z])/g, (g) => g[1].toUpperCase());
          const pascalCase = camelCase.charAt(0).toUpperCase() + camelCase.slice(1);
          js += `export const ${pascalCase} = "${token.value}";\n`;
        });
        
        // Theme tokens
        if (Object.keys(themeTokens.dark).length > 0) {
          js += '\n// Theme-specific tokens\n';
          js += 'export const themes = {\n';
          js += '  light: {\n';
          Object.entries(themeTokens.light).forEach(([name, token]) => {
            const camelCase = name.replace(/-([a-z])/g, (g) => g[1].toUpperCase());
            js += `    ${camelCase}: "${token.value}",\n`;
          });
          js += '  },\n';
          js += '  dark: {\n';
          Object.entries(themeTokens.dark).forEach(([name, token]) => {
            const camelCase = name.replace(/-([a-z])/g, (g) => g[1].toUpperCase());
            js += `    ${camelCase}: "${token.value}",\n`;
          });
          js += '  }\n';
          js += '};\n\n';
          
          // Theme utility function
          js += '// Apply theme to CSS custom properties\n';
          js += 'export function applyTheme(theme) {\n';
          js += '  if (typeof document === "undefined") return;\n';
          js += '  const root = document.documentElement;\n';
          js += '  const tokens = themes[theme];\n';
          js += '  if (tokens) {\n';
          js += '    Object.entries(tokens).forEach(([key, value]) => {\n';
          js += '      const cssVar = "--" + key.replace(/([A-Z])/g, "-$1").toLowerCase();\n';
          js += '      root.style.setProperty(cssVar, value);\n';
          js += '    });\n';
          js += '    root.setAttribute("data-theme", theme);\n';
          js += '  }\n';
          js += '}\n';
        }
        
        return js;
      }
    });

    // Configure Style Dictionary
    const sd = new StyleDictionary({
      source: [tokensJsonPath],
      platforms: {
        scss: {
          transformGroup: 'scss',
          buildPath: outputDir + '/',
          files: [
            {
              destination: 'groundwork-tokens.scss',
              format: 'scss/variables',
              options: {
                outputReferences: true
              }
            },
            {
              destination: 'groundwork-tokens-themes.scss',
              format: 'scss/theme-aware'
            }
          ]
        },
        css: {
          transformGroup: 'css',
          buildPath: outputDir + '/',
          files: [{
            destination: 'groundwork-tokens-sd.css',
            format: 'css/variables',
            options: {
              outputReferences: true
            }
          }]
        },
        js: {
          transformGroup: 'js',
          buildPath: outputDir + '/',
          files: [
            {
              destination: 'groundwork-tokens.js',
              format: 'javascript/es6'
            },
            {
              destination: 'groundwork-tokens.cjs',
              format: 'javascript/module'
            },
            {
              destination: 'groundwork-tokens-themes.js',
              format: 'javascript/theme-aware'
            }
          ]
        },
        json: {
          transformGroup: 'js',
          buildPath: outputDir + '/',
          files: [
            {
              destination: 'groundwork-tokens.json',
              format: 'json/nested'
            },
            {
              destination: 'groundwork-tokens.tokens.json',
              format: 'json/flat',
              options: {
                outputReferences: false
              }
            },
            {
              destination: 'groundwork-tokens-themes.json',
              format: 'json/theme-aware'
            }
          ]
        },
        typescript: {
          transformGroup: 'js',
          buildPath: outputDir + '/',
          files: [{
            destination: 'groundwork-tokens.d.ts',
            format: 'typescript/es6-declarations'
          }]
        }
      }
    });

    // Build all formats
    await sd.buildAllPlatforms();

    // Clean up temporary directory
    fs.rmSync(tempDir, { recursive: true, force: true });

    console.log('✅ Style Dictionary generation successful!');
    console.log('Generated formats:');
    console.log('  • SCSS variables: dist/groundwork-tokens.scss');
    console.log('  • SCSS with themes: dist/groundwork-tokens-themes.scss');
    console.log('  • JavaScript ES6: dist/groundwork-tokens.js');
    console.log('  • JavaScript with themes: dist/groundwork-tokens-themes.js');
    console.log('  • JavaScript CJS: dist/groundwork-tokens.cjs');
    console.log('  • TypeScript defs: dist/groundwork-tokens.d.ts');
    console.log('  • JSON tokens: dist/groundwork-tokens.json');
    console.log('  • JSON with themes: dist/groundwork-tokens-themes.json');

  } catch (error) {
    console.error('❌ Style Dictionary generation failed:', error);
  }
}

/**
 * Deep merge utility
 */
function deepMerge(target, source) {
  const result = { ...target };
  
  for (const key in source) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      result[key] = deepMerge(result[key] || {}, source[key]);
    } else {
      result[key] = source[key];
    }
  }
  
  return result;
}

generateWithStyleDictionary();