// SPDX-License-Identifier: MIT
import { existsSync, lstatSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { readPackage } from "./checkouts.js";

/** Windows npm workspace junctions contain an absolute path. Refresh a broken junction using
 * the server in this checkout, so Quasar can start immediately after the checkout is renamed. */
export function refreshServerWorkspace(root) {
  if (process.platform !== "win32") return;

  const server = join(root, "server");
  const name = readPackage(server)?.name;
  if (!name) return;

  for (const base of [root, join(root, "src-electron")]) {
    const entry = join(base, "node_modules", name);
    if (existsSync(entry) || !lstatSync(entry, { throwIfNoEntry: false })?.isSymbolicLink()) continue;
    unlinkSync(entry);
    symlinkSync(server, entry, "junction");
  }
}
