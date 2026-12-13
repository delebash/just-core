// SPDX-License-Identifier: MIT
import { resolve } from "node:path";

// The UI kit is consumed from source. Resolve its peers from the app so Vue,
// Quasar and their plugins are shared by the app and the kit.
const rendererDedupe = [
  "vue", "quasar", "@floating-ui/dom", "pinia", "vue-router", "vue-i18n",
  "marked", "@vueuse/core", "@internationalized/number", "qrcode",
];

// These folders contain server code, user data, test fixtures, generated
// output or standalone tools. Vite only needs to watch the renderer inputs.
const rendererWatchIgnores = [
  "**/server/**", "**/data/**", "**/e2e/**", "**/dist/**", "**/release/**",
  "**/preview/**", "**/tools/**",
];

export function configureRendererVite(vite, { root, kitUi, extraRoots = [], extraIgnored = [] }) {
  const server = vite.server ?? {};
  const watch = server.watch ?? {};
  const fs = server.fs ?? {};
  vite.resolve = {
    ...vite.resolve,
    dedupe: [...new Set([...(vite.resolve?.dedupe ?? []), ...rendererDedupe])],
  };
  vite.server = {
    ...server,
    watch: { ...watch, ignored: [].concat(watch.ignored ?? [], rendererWatchIgnores, extraIgnored) },
    fs: { ...fs, allow: [...new Set([...(fs.allow ?? []), root, kitUi, ...extraRoots])] },
  };
  vite.build = { ...vite.build, license: { fileName: "THIRD_PARTY_NOTICES.md" } };
}

export function rendererUnitTestConfig({ root, kitUi, vue, aliases, testOptions }) {
  return {
    plugins: [
      {
        name: "quasar-build-per-environment",
        enforce: "pre",
        resolveId(id, importer, options) {
          if (id !== "quasar" || this.environment?.config?.consumer !== "client") return null;
          return this.resolve("quasar/dist/quasar.client.js", importer, { ...options, skipSelf: true });
        },
      },
      // Keep template asset paths as URLs so the tests do not import image files.
      vue({ template: { transformAssetUrls: false } }),
    ],
    resolve: {
      alias: {
        "@renderer": resolve(root, "src"),
        "@delebash/ui": resolve(kitUi, "src"),
        "#q-app": "@quasar/app-vite",
        ...aliases,
      },
      dedupe: [...rendererDedupe],
    },
    test: {
      environment: "node",
      include: ["src/**/*.test.js"],
      coverage: { provider: "v8", include: ["src/**/*.{js,vue}"], reportsDirectory: "coverage/renderer" },
      ...testOptions,
    },
  };
}
