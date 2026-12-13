// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

export function readPackage(directory) {
  try {
    return JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
  } catch {
    return null;
  }
}

export function siblingDirectories(parent) {
  return readdirSync(parent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(parent, entry.name));
}

export function findServerCheckout(parent, packageName) {
  const matches = siblingDirectories(parent).filter((dir) => readPackage(join(dir, "server"))?.name === packageName);
  if (matches.length > 1) {
    // Use the standard checkout when it is present alongside extra worktrees.
    const standard = matches.find((dir) => readPackage(dir)?.repository?.endsWith?.(`/${basename(dir)}`));
    if (standard) return standard;
    throw new Error(`Multiple checkouts for ${packageName}: ${matches.join(", ")}`);
  }
  return matches[0] ?? null;
}
