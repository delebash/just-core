// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

function manifest(directory, ...parts) {
  try {
    return JSON.parse(readFileSync(join(directory, ...parts, "package.json"), "utf8"));
  } catch {
    return null;
  }
}

function serverPackage(checkout) {
  const server = manifest(checkout, "server");
  return server?.dependencies?.["@delebash/core"] ? server.name : null;
}

export function sameCachePath(a, b) {
  const key = (path) => process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
  return key(a) === key(b);
}

function inTemp(directory) {
  if (!directory) return false;
  const rel = relative(tmpdir(), directory);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}

/** A source checkout follows its own data directory. Discover other checkouts beside it from
 * their server manifests, so registered paths can follow the same checkout after it moves. */
export function workspaceCaches(dataDir, sourceRoot = null) {
  const checkout = sourceRoot || (dataDir && sameCachePath(dataDir, join(dirname(dataDir), "data")) ? dirname(dataDir) : null);
  if (!checkout || !serverPackage(checkout)) return [];
  // An isolated test or scratch server must not discover the developer's live AI cache.
  if (!inTemp(checkout) && (process.env.VITEST || process.env.PYTEST_CURRENT_TEST || inTemp(dataDir) || inTemp(process.env.JUST_AI_HOME))) return [];
  const workspace = dirname(checkout);
  let entries;
  try {
    entries = readdirSync(workspace, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    if (!entry.isDirectory()) return [];
    const directory = join(workspace, entry.name);
    const root = join(directory, "data", "ai-cache");
    try {
      if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) return [];
    } catch {
      return [];
    }
    const owner = serverPackage(directory);
    if (!owner) return [];
    const product = manifest(directory)?.productName || owner;
    return [{ root, owner, product, lastSeen: "" }];
  });
}

/** Repair old absolute defaults conservatively. The old checkout must be gone, and exactly
 * one sibling must match its historical name. An orphan cache recreated at the old path can
 * still exist, so checking only whether the cache directory exists misses this case. */
export function relocatedWorkspaceCache(savedRoot, owner, candidates) {
  const current = candidates.find((cache) => sameCachePath(cache.root, savedRoot));
  if (current && (!owner || current.owner === owner)) return current;

  const oldCheckout = dirname(dirname(savedRoot));
  if (!owner && (
    !sameCachePath(savedRoot, join(oldCheckout, "data", "ai-cache")) ||
    serverPackage(oldCheckout) || manifest(oldCheckout)
  )) return null;

  const nameKey = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const oldName = nameKey(basename(oldCheckout));
  const matches = candidates.filter((cache) => {
    if (owner) return cache.owner === owner;
    const checkout = dirname(dirname(cache.root));
    if (!sameCachePath(dirname(checkout), dirname(oldCheckout))) return false;
    const names = [basename(checkout), cache.owner.replace(/-server$/, "")];
    return names.some((name) => nameKey(name) === oldName || `${nameKey(name)}app` === oldName);
  });
  return matches.length === 1 ? matches[0] : null;
}
