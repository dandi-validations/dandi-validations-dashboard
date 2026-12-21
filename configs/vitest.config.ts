import { defineConfig } from "vitest/config";
import { createVitestConfig } from "@brain-bbqs/config/vitest";

export default defineConfig(
  createVitestConfig({
    rootDir: new URL("..", import.meta.url),
    // Pure-logic suites run under node; a suite that needs a DOM opts in with a
    // `// @vitest-environment jsdom` docblock on its first line.
    environment: "node",
    // Ratchet thresholds: set just below the current measured coverage so any regression fails
    // locally (and in CI) before the Codecov upload. Raise these as coverage improves; they are
    // not a target, only a floor.
    thresholds: {
      statements: 99.0,
      branches: 94.5,
      functions: 99.2,
      lines: 99.6,
    },
  }),
);
