#!/usr/bin/env node
/**
 * Ensures iOS 27.1-only UIKit paths use the UIKit SDK version guard, not Swift compiler version.
 *
 * Usage: node scripts/check-ios-sdk-guards.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PLUGIN_SWIFT = path.join(
  ROOT,
  "ios/Sources/NativeNavigationPlugin/NativeNavigationPlugin.swift",
);

const IOS_271_SYMBOLS = [
  "UIHingeInteraction",
  "UIVerticalBarBehavior",
  "duoReservedRegions",
  "axisBehavior",
  "verticalBarCompressionBehavior",
  "setNeedsUpdateOfVerticalBarConfiguration",
  "systemTraitsAffectingVerticalBarEdge",
  "childViewControllerForPreferredVerticalBarBehavior",
];

const SDK_GUARD = "canImport(UIKit, _version: 9127.0.85)";
const COMPILER_GUARD = "#if compiler(>=6.4)";

function fail(message) {
  console.error(`check-ios-sdk-guards: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(PLUGIN_SWIFT)) {
  fail(`missing ${PLUGIN_SWIFT}`);
}

const source = fs.readFileSync(PLUGIN_SWIFT, "utf8");

if (!source.includes(SDK_GUARD)) {
  fail(`expected ${SDK_GUARD} in NativeNavigationPlugin.swift`);
}

const blocks = [...source.matchAll(/#if compiler\(>=6\.4\)([\s\S]*?)#endif/g)];
for (const [, body] of blocks) {
  for (const symbol of IOS_271_SYMBOLS) {
    if (body.includes(symbol)) {
      fail(
        `${COMPILER_GUARD} wraps iOS 27.1-only symbol ${symbol}; use ${SDK_GUARD}`,
      );
    }
  }
}

for (const symbol of IOS_271_SYMBOLS) {
  if (!source.includes(symbol)) {
    continue;
  }
  const idx = source.indexOf(symbol);
  const windowStart = Math.max(0, idx - 1200);
  const window = source.slice(windowStart, idx);
  if (window.includes(COMPILER_GUARD) && !window.includes(SDK_GUARD)) {
    fail(`symbol ${symbol} is guarded by compiler version instead of UIKit SDK version`);
  }
}

console.log("check-ios-sdk-guards: ok");