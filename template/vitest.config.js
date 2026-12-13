// SPDX-License-Identifier: MIT
// Renderer tests use the same kit dependencies as the Quasar build.
import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";
import { rendererUnitTestConfig } from "../scripts/lib/renderer-config.js";

const root = import.meta.dirname;

export default defineConfig(rendererUnitTestConfig({
  root,
  kitUi: resolve(root, "../packages/ui"),
  vue,
}));
