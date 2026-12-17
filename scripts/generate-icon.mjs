/**
 * Deprecated: kept so old docs and scripts keep working.
 *
 * The icon master is generated from the modern brand mark
 * (brand/app-icon.png) by scripts/generate-app-icon.mjs, and the Android
 * launcher set by scripts/generate-android-icons.mjs. This shim just calls
 * the former so `node scripts/generate-icon.mjs` no longer rewrites the
 * master from the legacy SVG logo.
 *
 * Run:  npm run icons
 */
import './generate-app-icon.mjs';
