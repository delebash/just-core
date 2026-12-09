// SPDX-License-Identifier: MIT
// Runner config — engine DEFAULTS + the standalone fallback (the port of
// llm_runner/runner/config.py).
//
// There is NO `runner-manifest.json` (decided 2026-06-27: config is data, it belongs in the
// DB, seeded `built_in`). These module CONSTANTS are the single source of truth for the
// llama.cpp build/binaries + the VRAM safety margin:
//   * the host (`installLlm`) seeds them into the DB (`runner_binary` / `runner_setting`)
//     where they become user-editable, and injects a DB-backed `configFn` into the runner
//     service;
//   * `defaultConfig()` builds the same RunnerConfig straight from these constants for
//     STANDALONE runner use (no host DB wired), and `llm/seed.js` imports these to seed the
//     DB (one source of truth, no duplication).
//
// The base/moe/dense flag presets are NOT here — they live in the DB `switch_presets` and
// reach the spawn via the runner's `switchesFn` → `Overrides`.
//
// NOTE for the seed port: Python seeds the float constants with `str(x)` ("20.0", "0.1"),
// which `String(x)` does not reproduce for whole numbers ("20") — use `pyFloat(x)` from
// platform/pyjson.js for the DEFAULT_BAND_* / DEFAULT_SPEED_FLOOR_GRACE / DEFAULT_BW_EFF_* /
// DEFAULT_CALIB_*_MB rows.

import { model } from "../platform/models.js";
import { RunnerConfig } from "./schema.js";

// EXACT llama.cpp release tag (never "latest" — reproducible spawns).
// b12110 → b12977 (2026-12-08). The stable v1.1.1's nightly-tag.txt names b12977. The seed
// uses the archive names and SHA-256 digests from that build's GitHub release.
// b11960 → b12110 (2026-11-07; the family release: every pinned engine at its latest — b12110 is the stable v0.9.0's
// build). Checked before the move (docs/plans/2026-11-07-family-release.md; the watch doc's review log): all 150 commit
// titles b11961–b12110 read; no flag, models.ini key, request field, router route or placement rule the kit uses changed
// (arg.cpp loses only the Windows argv rebuild: the exes' new manifest makes their code page UTF-8, #31329 / #31417); the
// seven rows' names are unchanged and the two Windows cudart zips byte-identical.
// b11239 → b11960 (2026-10-29; the user: every pinned engine at its latest for the family release). b11960 is the build
// GitHub's latest release, the stable v0.8.0, names (its nightly-tag.txt). Checked before the move (the watch doc's
// review log, 2026-10-29): all 721 commit titles b11240–b11960 read; every flag, models.ini key, request field, router
// route and placement rule the kit uses is unchanged; Step 0b passes (the kit's predicted model MiB within 1 MiB of
// llama-fit-params on two models, five configs); and on the card through the router, JustWrite's two Gemma-4 + MTP rows
// load, answer their JSON contract under the draft (upstream #30419 doesn't fire), survive a 10-request shared-prefix
// run (#31077) and unload in 1.1 s (#30975). Drafted output ≠ greedy, as on every pin since the 2026-09-28 re-measure.
// b10750 → b11239 (2026-09-28, the #29168 re-measure; user: "do 1" = move the pin to head).
// The earlier b10750 pin ("the last build before upstream broke MTP") did NOT survive a
// real-prompt test: its 0.823 → 0.481 acceptance drop was measured with ONE raw
// `/completion` prompt and no chat template. Through `/v1/chat/completions` — the only path
// the family sends — b10750, b10751 and b11239 are level (acceptance within 0.02 on three
// prompts, the draft 1.10–1.31× faster on every build), and drafted output ≠ greedy on EVERY
// build there. b11239 carries every post-b10750 fix. Record:
// docs/plans/2026-09-19-engine-update-safety-and-stable-channel.md §10. All seven rows
// resolve, re-verified against `gh api releases/tags/b11239` on 2026-09-28 (three renamed:
// win cuda-13.3 → 13.4, win + ubuntu rocm-7.14 → rocm-10.0).
// Seeding is insert-if-missing, so an EXISTING DB keeps its old `pinned_build` row — bump it
// in the UI (Settings → AI → engine Binaries panel); this constant fixes fresh installs and
// the panel's "reset to defaults". The Update button compares the stable channel's build
// with the build ON DISK (`update_check`) and also offers the seeded pin.
// (history: runner/config.py)
export const DEFAULT_PINNED_BUILD = "b12977";

// Reserve this much VRAM headroom when computing the GPU layer split.
export const DEFAULT_SAFETY_MARGIN_MB = 1024;

// The most context an UNTUNED model is handed automatically: computed ctx becomes
// min(trained, KV-affordable, this cap). A CAP, never a pin — an explicit ctx from a
// tune/preset/request always overrides, and a smaller-trained model keeps its own window
// (fit-redesign §8.1; every measured tune on all three known machines chose 32768, while
// the uncapped policy handed a cheap-KV MoE 131,072 — ~2.7 GB of KV before any weights,
// the poisoned-launch defect of §1.5). 0 = uncapped. DB-editable via runner_setting
// `ctx_cap_tokens` + the GUI field beside the margin.
export const DEFAULT_CTX_CAP_TOKENS = 32768;

// How long a good "is there a newer engine?" answer from GitHub is kept, in minutes (2026-10-29): every open of the
// Engine panel or the AI page asked, unauthenticated (60 requests an hour). 0 = ask every time. DB-editable via
// runner_setting `update_check_minutes` + the field beside the update policy.
export const DEFAULT_UPDATE_CHECK_MINUTES = 60;

// Fit-redesign Phase 2 (§8.21, §13.13) — the two floor-rule seeded facts: the canonical
// floor prices KV at MINIMAL-USABLE context ("can it run at all"; the fit verdict prices
// the real config), and the RAM floor is file + headroom. Seeded runner_setting rows.
export const DEFAULT_FLOOR_CTX_TOKENS = 4096;
export const DEFAULT_RAM_HEADROOM_MB = 4096;

// Fit-redesign Phase 3 (§8.14) — the speed-band thresholds, tok/s minimums: fast ≥ 20
// (well past reading speed) · fine ≥ 8 (the DECIDED "comfortable" reading-speed line) ·
// slow ≥ 2 · below = painful. Seeded runner_setting rows. Start values, not law.
export const DEFAULT_BAND_FAST_TOKS = 20.0;
export const DEFAULT_BAND_FINE_TOKS = 8.0;
export const DEFAULT_BAND_SLOW_TOKS = 2.0;

// The same bands for a kit runtime's models (the one-way-per-job fold, 2026-10-27), each kind in its own unit
// (fit.speedBand): an image runtime in seconds per image, lower is faster — fast ≤ 30 (FLUX.2 klein on an RTX
// 2070: 15–20 s, measured) · fine ≤ 120 · slow ≤ 300 · beyond = painful (the CPU build: ~10 minutes, house-paint's
// RESEARCH §9). Seeded runner_setting rows `band_<fast|fine|slow>:<kind>` for an app that turns the runtime on
// (seed.seedRuntimeBinaries); the dead zone is the chat bands' own `band_deadzone_frac`. Start values, not law.
export const DEFAULT_RUNTIME_BANDS = Object.freeze({
  image: Object.freeze({ fast: 30, fine: 120, slow: 300, lowerIsFaster: true, unit: "s/image" }),
  // a vision model: one image's encode, recorded by the app's adapter (the finish list's C23, 2026-10-29 — house-paint
  // measured SAM 3's encode on the CPU at 13–16 s)
  vision: Object.freeze({ fast: 5, fine: 20, slow: 60, lowerIsFaster: true, unit: "s/image" }),
  // speech and transcription (audio.cpp, round E): seconds of audio per second of work, higher is faster — fine at 2×,
  // JustVoice's decided "fast enough on the CPU" (its cpu_min_realtime); slow at 1×, real time (below it a line takes
  // longer to make than to hear); fast at 5×, the kit's start value (the user's word pending, 2026-10-29)
  tts: Object.freeze({ fast: 5, fine: 2, slow: 1, lowerIsFaster: false, unit: "x realtime" }),
  stt: Object.freeze({ fast: 5, fine: 2, slow: 1, lowerIsFaster: false, unit: "x realtime" }),
  // music and sound effects (audio.cpp's generation task, JustDirect 2026-11-06): seconds of audio per second, as speech —
  // measured on the 8 GB card: Stable Audio 3 Medium 30 s in 4–4.5 s, its SFX model 10 s in 1.7–2.4 s, ACE-Step Turbo
  // 60 s in 12 s (all fast)
  music: Object.freeze({ fast: 5, fine: 2, slow: 1, lowerIsFaster: false, unit: "x realtime" }),
  sfx: Object.freeze({ fast: 5, fine: 2, slow: 1, lowerIsFaster: false, unit: "x realtime" }),
  // lip-sync: seconds of video per second — LatentSync 1.6 Q8 redrew a 5 s 1280×704 clip in 514 s there (0.01×, slow);
  // fine at a fiftieth of real time, fast at a tenth
  lipsync: Object.freeze({ fast: 0.1, fine: 0.02, slow: 0.005, lowerIsFaster: false, unit: "x realtime" }),
  // a video clip (sd.cpp, JustDirect 2026-11-06): seconds of clip per second of work, as lip-sync — measured on the 8 GB
  // card with LTX-2.3 Q4_K_M: one pass 1280×704 × 97 in about 395 s (0.0098×), guided by depth or paths 545–699 s
  // (0.0056–0.0071×), a 13 s two-stage take in 840 s (0.0155×). The user accepted about 7 minutes a clip, so all of them
  // are fine; fine at 0.005× (a 4 s clip in about 13 minutes), fast at 0.05×, slow at 0.002×
  video: Object.freeze({ fast: 0.05, fine: 0.005, slow: 0.002, lowerIsFaster: false, unit: "x realtime" }),
});

// Speed-truth plan 2026-09-19 §5 — the band DEAD ZONE. A PREDICTED tok/s within this
// fraction of any band threshold ships band "" so the chip shows the number ("~7.9 tok/s")
// instead of a word the next probe reading may flip: on the author's box the flagship
// predicts 7.9 against a fine-line of 8.0, and a ±2 % RAM-probe wobble crosses it. A
// MEASURED speed always keeps its word.
export const DEFAULT_BAND_DEADZONE_FRAC = 0.1;

// Speed-truth plan 2026-09-19 §7 — the speed FLOOR in the fallback pick (boxes with no
// curated class tune): a model whose measured-or-predicted tok/s is below
// band_fine_toks × (1 − this) is not "fast enough". The grace is not optional: on the
// author's box a HARD 8.0 floor would drop the flagship (pred 7.9, quality rank 5) for E4B
// (rank 23) over a 0.1 tok/s rounding error. 0.2 → floor 6.4.
export const DEFAULT_SPEED_FLOOR_GRACE = 0.2;

// Speed-truth plan 2026-09-19 §6 — the ONE-MINUTE SPEED CHECK's test model, served from the
// kit's own GitHub release (ruling 2026-09-19: never from a third-party repo that can
// vanish). The file is sha-pinned, so its byte facts are constants of THAT file: read from
// its tensor table on 2026-09-19 — `*_exps` 731.4 MB of 820.1 MB of tensors, 8 of 32 experts
// active per token → 182.8 MB; everything else 88.7 MB. Source:
// bartowski/granite-3.1-1b-a400m-instruct-GGUF (IBM Granite 3.1 1B-A400M, Apache-2.0),
// redistributed unmodified — the release notes carry the license.
export const DEFAULT_CALIB_MODEL_URL =
  "https://github.com/delebash/just-core/releases/download/calib-v1/granite-3.1-1b-a400m-instruct-Q4_K_M.gguf";
export const DEFAULT_CALIB_MODEL_SHA256 = "3a2ec1c2a78cb29d901e29bbf5162dcd03381e13803d2cbdcff838d4d08142eb";
export const DEFAULT_CALIB_MODEL_SIZE_BYTES = 821_847_360;
export const DEFAULT_CALIB_ACTIVE_EXPERT_MB = 182.8;
export const DEFAULT_CALIB_NONEXPERT_MB = 88.7;

// Fit-redesign Phase 3 (§5.5 corrected + §13.8) — the two EFFICIENCY FAMILIES converting
// raw pool bandwidth into effective decode bandwidth. Two families because the pools are
// different physical processes (streamed device reads vs scattered expert gather):
// device-compute measured ≈0.59 of spec on the author's box; host-CPU converged 0.10–0.22
// across three independent derivations — seeded at 0.15, the low half (err-slow, §8.17).
// Measurement-DERIVED bandwidth bypasses these entirely.
export const DEFAULT_BW_EFF_DEVICE = 0.6;
export const DEFAULT_BW_EFF_HOST = 0.15;

// The RAM COPY PROBE's own factor — calibrated ONCE against the measured-model path, live
// on the author's desktop 2026-08-13: the probe reads 19.01 GB/s there while the measured
// host effective window is 6.9–10.6 GB/s — 19.01 × 0.40 = 7.6, the same low-mid position the
// class-seed math was designed to (51.2 × 0.15 = 7.68). It cannot share the generic host
// factor (19.01 × 0.15 = 2.85 → a band lie). The probe is topology-aware (single + threaded
// passes, best wins), so this factor is the STREAMING → SCATTERED-EXPERT-GATHER discount —
// an access-pattern property that transfers across machines far better than any spec
// ratio. Refinable per box via the settings row.
export const DEFAULT_BW_EFF_HOST_PROBE = 0.4;

// Fit-redesign Phase 5 (§13.2): keep-latest-K persisted load footprints per (model,
// machine, fingerprint) — without a cap, 'load' rows grow unboundedly.
export const DEFAULT_LOAD_ROWS_KEEP = 3;

// Router mode (P1e): the count-based co-resident cap (`--models-max`; the arbiter works
// WITHIN it) and the native idle-unload TTL (`--sleep-idle-seconds`; 0 = never sleep).
// models_max=2 keeps a chat model + a tiny embed co-resident on a small card; sleep_idle=900 s
// keeps the active model warm through normal writing pauses.
export const DEFAULT_MODELS_MAX = 2;
export const DEFAULT_SLEEP_IDLE_SECONDS = 900;

// A download's own connections and retries are the downloader's (download.js), not settings
// (decided 2026-10-18: "a user should never need to touch download settings it should just work
// at the best possible speed"; the "Faster downloads" settings were removed).
// CONCURRENT model downloads (2026-07-20): how many model downloads may run in parallel.
// Read LIVE at admission so the knob is tunable without a restart.
export const DEFAULT_DOWNLOAD_MAX_CONCURRENT = 4;
// Its upper bound (#10, 2026-07-17): >10 concurrent whole-model downloads thrash the disk + CDN.
// The write path (engine-config PUT) and the lifecycle admission gate both clamp to it — ONE
// source, so a raw DB poke can't route around it either.
export const MAX_DOWNLOAD_CONCURRENT = 10;

// Prebuilt llama-server distributions, selected by (platform, gpu). We never install a CUDA
// toolkit — we only DETECT the system and pick the matching prebuilt build; the Windows CUDA
// builds additionally need the separate cudart runtime DLLs (`runtime_url`), unpacked
// alongside the exe. Windows assets are `.zip`, macOS/Linux `.tar.gz`. This seeds fresh
// installs + "reset to defaults"; the server never composes a URL, it fetches whatever
// concrete URL is stored.
//
// Every filename was verified against the release's own asset list (GET
// api.github.com/repos/ggml-org/llama.cpp/releases/tags/<build>) — do NOT hand-edit a name
// from memory. UPSTREAM RENAMES THESE: substituting the tag into a stored name is NOT enough
// (Windows AMD went hip-radeon → rocm-7.14 → rocm-10.0, Linux AMD rocm-7.2 → absent for ~180
// builds → rocm-10.0, Windows CUDA 13 → 13.4 after b10964 → 13.5 at this pin), so the UPDATE flow resolves names
// from the target release's own asset list (`binary.resolveReleaseAssets`); these literals
// only seed a FRESH database. The Windows cudart-* companion is tied to its asset's CUDA
// version; on Linux, from b10969, it is build-tagged.
//
// The rows keep Python's snake_case keys: they are seed DATA mapped onto `runner_binary`
// columns (seed + the reset-to-defaults path read `b.asset_url`, `b.server_exe`, …). `sha256` / `runtime_sha256`: GitHub's
// digest of each archive (GET …/releases/tags/b12977, 2026-12-08) — a download is checked against it (binary.js).
const REL = `https://github.com/ggml-org/llama.cpp/releases/download/${DEFAULT_PINNED_BUILD}`;
export const DEFAULT_BINARIES = [
  {
    platform: "windows",
    gpu: "cuda12",
    source: "github",
    asset_url: `${REL}/llama-${DEFAULT_PINNED_BUILD}-bin-win-cuda-12.4-x64.zip`,
    sha256: "0a95aeee1a1289fb88b982f40885d9a404a5d924d127c8f8b75e6242a24a9591",
    runtime_url: `${REL}/cudart-llama-bin-win-cuda-12.4-x64.zip`,
    runtime_sha256: "8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6",
    server_exe: "llama-server.exe",
  },
  {
    platform: "windows",
    gpu: "cuda13",
    source: "github",
    asset_url: `${REL}/llama-${DEFAULT_PINNED_BUILD}-bin-win-cuda-13.5-x64.zip`,
    sha256: "9498ee96fc0f1864422d0d9cc82edb0d5e604e3dc1b4dc80560d356a5d623a6e",
    runtime_url: `${REL}/cudart-llama-bin-win-cuda-13.5-x64.zip`,
    runtime_sha256: "c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba",
    server_exe: "llama-server.exe",
  },
  // Windows AMD has been renamed TWICE upstream: win-hip-radeon (≤ b10398) → win-rocm-7.14 →
  // win-rocm-10.0 (b10767, #27803; this pin).
  {
    platform: "windows",
    gpu: "rocm",
    source: "github",
    asset_url: `${REL}/llama-${DEFAULT_PINNED_BUILD}-bin-win-rocm-10.0-x64.zip`,
    sha256: "b9db5b399f73743623151d88bd246588b733423e8fedc1566228ba08a78d3d9e",
    server_exe: "llama-server.exe",
  },
  {
    platform: "windows",
    gpu: "vulkan",
    source: "github",
    asset_url: `${REL}/llama-${DEFAULT_PINNED_BUILD}-bin-win-vulkan-x64.zip`,
    sha256: "7eb25d19b6279242eadcd6bca45a1ffb2660b7de7fe074014ae6e2dc739c511f",
    server_exe: "llama-server.exe",
  },
  // The cpu rows are RETIRED (user, 2026-07-07: "deleet" — a CPU-only machine can't run
  // local LLMs at usable speed, so no cpu build is offered or ever downloaded). A box with no
  // usable GPU resolves to NO engine (selectBinary → null); the seeder prunes previously
  // seeded built-in cpu rows from existing DBs.
  {
    platform: "macos",
    gpu: "metal",
    source: "github",
    asset_url: `${REL}/llama-${DEFAULT_PINNED_BUILD}-bin-macos-arm64.tar.gz`,
    sha256: "3eca6041c3a4e1a42c56136c34b88c55f5dc52028b8947f3e688548de1d7b1c9",
    server_exe: "llama-server",
  },
  // Linux AMD: rocm-7.2 (≤ b10397) → NO asset for b10398-b10581 → rocm-7.14 → rocm-10.0
  // (b10767; this pin).
  {
    platform: "linux",
    gpu: "rocm",
    source: "github",
    asset_url: `${REL}/llama-${DEFAULT_PINNED_BUILD}-bin-ubuntu-rocm-10.0-x64.tar.gz`,
    sha256: "5ceb725790715a57e3dce0f4098bb46e8794fcc7cebb1d8af828d033d6a5f911",
    server_exe: "llama-server",
  },
  {
    platform: "linux",
    gpu: "vulkan",
    source: "github",
    asset_url: `${REL}/llama-${DEFAULT_PINNED_BUILD}-bin-ubuntu-vulkan-x64.tar.gz`,
    sha256: "0c594d3959fc30b3bec61f7a6a488552bc78d97f3793ebd9e96400a4c168381a",
    server_exe: "llama-server",
  },
  // The Linux CUDA Docker row has no pin-faithful image — per-build image
  // tags were discontinued, leaving rolling tags that track master. The row stays as the
  // FUTURE seam (never auto-selected — see binary.selectBinary); until a digest is captured
  // at a pin bump, Linux+NVIDIA selects the pinned vulkan archive.
  {
    platform: "linux",
    gpu: "cuda12",
    source: "docker",
    image: "ghcr.io/ggml-org/llama.cpp:server-cuda",
    server_exe: "llama-server",
  },
];

// ─── stable-diffusion.cpp — the kit's image runtime (docs/plans/2026-10-24-engines-the-llama-way.md, K2) ───
// Its builds are seed DATA like llama.cpp's: rows in `runtime_binary` (runtime "sdcpp"), the pin in
// `runner_setting` `pinned_build:sdcpp`, seeded insert-if-missing for an app that turns the runtime on
// (installLlm({ runtimes: ["sdcpp"] })) and editable there. Pinned at master-1024-77b72a2, its latest release (the
// family release moves every pinned engine to its latest — the user, 2026-10-29); master-1004-a85db96 was the first build
// with mid-render Cancel, /sdcpp/v1/models/status and /unload (measured on this PC, RESEARCH "stable-diffusion.cpp's
// server, measured on this PC"). Each row is a release asset with the size and SHA-256 GitHub's API reports
// (GET …/releases/tags/<tag>, 2026-10-29), and what it unpacks to (`asset_unpacked_bytes`, `runtime_unpacked_bytes` —
// the sum of each zip's entries, read from its central directory by range requests, 2026-10-29: the room an install
// needs beside its zips, RESEARCH "stable-diffusion.cpp's builds unpacked"). The cudart zip is byte-identical to
// master-1004's (the same digest). `requires`: what a build needs from the system, said before the
// download — on Windows the Visual C++ runtime's DLLs its binaries import (Microsoft's redistributable, never
// shipped), the macOS build's minos 26.0, the Linux builds' GLIBC 2.38 (built on Ubuntu 24.04) — measured on
// master-973's binaries by house-paint (the same release workflow; master-1024's names show the same macOS 26.6.2 and
// Ubuntu 24.04 bases — carried over, not re-measured). No Linux CUDA build is published (NVIDIA
// on Linux takes Vulkan); the macOS zip is one universal build with Metal.
// From 2026-11-08 the pin is OUR fork's release (github.com/delebash/stable-diffusion.cpp, branch `jd`: upstream plus
// the LTX guide frames, audio-to-video and the 8 GB memory fixes JustDirect's clips need — the kit's TASKS, "JustDirect's
// six decisions", item 1, NOT STANDARD by the user's word), built by upstream's own release workflow with its Linux jobs
// on ubuntu-24.04. jd-1078-3dba814 is upstream 3d315c4 merged. Its rows measured 2026-11-08: sizes and SHA-256 from
// GitHub's API, unpacked sizes from each zip's central directory (range requests), the Linux builds' highest GLIBC_2.x
// symbol 2.38 in every ELF of the CPU, Vulkan and ROCm zips, the macOS build's LC_BUILD_VERSION minos 26.0.0, and the
// Windows builds' Visual C++ DLL names from their exe and dll bytes (the ROCm build has no OpenMP: no VCOMP140). The cudart
// zip is the same file as upstream's (the same digest).
export const DEFAULT_SDCPP_BUILD = "jd-1078-3dba814";
const SD_REL = `https://github.com/delebash/stable-diffusion.cpp/releases/download/${DEFAULT_SDCPP_BUILD}`;
const SD_VC_DLLS = Object.freeze(["MSVCP140.dll", "VCRUNTIME140.dll", "VCRUNTIME140_1.dll", "VCOMP140.DLL"]);
const SD_VC_DLLS_NO_OPENMP = Object.freeze(["MSVCP140.dll", "VCRUNTIME140.dll", "VCRUNTIME140_1.dll"]);
const sdRow = (platform, gpu, asset, bytes, unpacked, sha256, extra = {}) => ({
  platform,
  gpu,
  source: "github",
  asset_url: `${SD_REL}/${asset}`,
  asset_bytes: bytes,
  asset_unpacked_bytes: unpacked,
  sha256,
  server_exe: platform === "windows" ? "sd-server.exe" : "sd-server",
  ...extra,
});
export const DEFAULT_SDCPP_BINARIES = [
  sdRow("windows", "cuda12", "sd-jd-3dba814-bin-win-cuda12-x64.zip", 366926855, 459080311, "03561f3cd9305668ee81cac9445a9f98bba450afa52712dbf1bbe70bdf15e56f", {
    runtime_url: `${SD_REL}/cudart-sd-bin-win-cu12-x64.zip`,
    runtime_bytes: 563452046,
    runtime_unpacked_bytes: 788957696,
    runtime_sha256: "fe20366827d357c00797eebb58244dddab7fd9a348d70090c3871004c320f38d",
    requires: { dlls: SD_VC_DLLS },
  }),
  sdRow("windows", "rocm", "sd-jd-3dba814-bin-win-rocm-10.1.0-x64.zip", 266083105, 1230471116, "2cac9f8f5310f4b945e7829b8d684001a836587f14a74b7d9a80f8b9aaaea99c", { requires: { dlls: SD_VC_DLLS_NO_OPENMP } }),
  sdRow("windows", "vulkan", "sd-jd-3dba814-bin-win-vulkan-x64.zip", 29954251, 89397841, "eb24152dc64f8cb4fa164026d5acb315655d0311b6af8f767e87c9be9ea392b4", { requires: { dlls: SD_VC_DLLS } }),
  sdRow("windows", "cpu", "sd-jd-3dba814-bin-win-cpu-x64.zip", 18183942, 49025617, "7e3ea4ecdb43d31ab270b4bbee5e4ac1bf8f0aa135c5a9fd56aec3988c5a74f6", { requires: { dlls: SD_VC_DLLS } }),
  sdRow("macos", "metal", "sd-jd-3dba814-bin-Darwin-macOS-26.7.2-arm64.zip", 37926653, 103248368, "93ceab2d9e3186a7d7ffe99bd9a1e49fff8c1549f9347b05ed1618ed0b851786", { requires: { macos: "26.0" } }),
  sdRow("linux", "rocm", "sd-jd-3dba814-bin-Linux-Ubuntu-24.04-x86_64-rocm-10.1.0.zip", 298521841, 1466360278, "aa5ae657f1c5a4dd8aa1ad3d5600473fad99847a368e24975ffa273c47eb7c51", { requires: { glibc: "2.38" } }),
  sdRow("linux", "vulkan", "sd-jd-3dba814-bin-Linux-Ubuntu-24.04-x86_64-vulkan.zip", 37942677, 104428096, "ebe4f695c0f31518f703b0be765591212767a8459a002ea07c8ea5668607bd0b", { requires: { glibc: "2.38" } }),
  sdRow("linux", "cpu", "sd-jd-3dba814-bin-Linux-Ubuntu-24.04-x86_64.zip", 27573106, 71403832, "a19eca36c609c863443045f4aa4cc49460b76b30e1cb6751ee32fb2c03375ded", { requires: { glibc: "2.38" } }),
];

/** A DEFAULT_BINARIES row (snake data keys) as a BinaryAsset value (camelCase fields). */
export function binaryAsset(b) {
  const out = { platform: b.platform, gpu: b.gpu };
  if ("source" in b) out.source = b.source;
  if ("asset_url" in b) out.assetUrl = b.asset_url;
  if ("runtime_url" in b) out.runtimeUrl = b.runtime_url;
  if ("image" in b) out.image = b.image;
  if ("sha256" in b) out.sha256 = b.sha256;
  if ("runtime_sha256" in b) out.runtimeSha256 = b.runtime_sha256;
  if ("server_exe" in b) out.serverExe = b.server_exe;
  return out;
}

/** The standalone fallback RunnerConfig, built from the constants above (no host DB
 * wired). Hosts inject a DB-backed `configFn` instead. */
export function defaultConfig() {
  return model(RunnerConfig, {
    llamacpp: {
      pinnedBuild: DEFAULT_PINNED_BUILD,
      binaries: DEFAULT_BINARIES.map(binaryAsset),
    },
    safetyMarginMb: DEFAULT_SAFETY_MARGIN_MB,
    modelsMax: DEFAULT_MODELS_MAX,
    sleepIdleSeconds: DEFAULT_SLEEP_IDLE_SECONDS,
    ctxCapTokens: DEFAULT_CTX_CAP_TOKENS,
  });
}

// ─── audio.cpp — the kit's speech runtime (round E, 2026-10-29: JustVoice's engines/audiocpp/release.js moved in) ───
// The user's fork (github.com/delebash/audio.cpp — the user's word, 2026-10-29: "Yes, pin the fork"): upstream audio.cpp
// plus the DSP program, voice packs, Turbo cloning and models registered at run time (`model_management`, from
// v0.9.0-jv.4). Rows as seed DATA like sd.cpp's: each archive's size and SHA-256 as GitHub's API reports them
// (GET …/releases/tags/v0.9.4-jv.7, 2026-11-10; the rows' first set from v0.9.2-jv.6, 2026-10-29), what a zip unpacks to (its central directory by range requests — a
// tar.gz row says 0: an install asks 5× its archive), and the Windows CUDA builds' runtime DLLs as their companion zip.
// CUDA 13.3 is the Blackwell build (the kit's chip rule picks it at compute capability ≥ 10). Linux NVIDIA takes Vulkan,
// as llama.cpp's rows do. The CPU builds are the PORTABLE ones: the plain build assumes this CPU's newest instructions
// and exits at start on an older one (audio.cpp issue #352). macOS: one Metal build per processor, as JustVoice's
// release.js had them — Apple silicon's on "macos" (`requires.arch` arm64), Intel's on its own platform word "macos-x64"
// (the table's key is runtime, platform, gpu — binary.rowFitsBox; put back 2026-10-29, round E B9: its size and digest
// from GitHub's API that day, the digest the one JustVoice pinned). `requires` otherwise not measured for these builds.
export const DEFAULT_AUDIOCPP_BUILD = "v0.9.4-jv.7";
const AC_REL = `https://github.com/delebash/audio.cpp/releases/download/${DEFAULT_AUDIOCPP_BUILD}`;
const acRow = (platform, gpu, asset, bytes, unpacked, sha256, extra = {}) => ({
  platform,
  gpu,
  source: "github",
  asset_url: `${AC_REL}/${asset}`,
  asset_bytes: bytes,
  asset_unpacked_bytes: unpacked,
  sha256,
  server_exe: platform === "windows" ? "audiocpp_server.exe" : "audiocpp_server",
  ...extra,
});
const acCudart = (asset, bytes, unpacked, sha256) => ({ runtime_url: `${AC_REL}/${asset}`, runtime_bytes: bytes, runtime_unpacked_bytes: unpacked, runtime_sha256: sha256 });
// eSpeak NG, the phonemizer Kokoro and Kitten read (AUDIOCPP_ESPEAK_LIBRARY / _DATA): GPL, so downloaded beside the build,
// never bundled — the espeakng-loader 0.2.4 wheel for this platform from PyPI, its library and data only (JustVoice's
// espeak.js; sizes and SHA-256 from PyPI's JSON, 2026-10-29 — the same digests JustVoice pinned).
const PYPI = "https://files.pythonhosted.org/packages";
const espeak = (pathTail, bytes, sha256) => [
  { name: "eSpeak NG 0.2.4", url: `${PYPI}/${pathTail}`, sha256, bytes, archive: "zip", take: "espeakng_loader", skipExt: [".py"], into: "espeak-ng-0.2.4", check: "espeak-ng-data" },
];
const ESPEAK_WIN = espeak("9d/ed/a3d872fbad4f3a3f3db0e8c31768ab14e77cd77306de16b8b20b1e1df7ea/espeakng_loader-0.2.4-py3-none-win_amd64.whl", 9437292, "41f1e08ac9deda2efd1ea9de0b81dab9f5ae3c4b24284f76533d0a7b1dd7abd7");
const ESPEAK_LINUX = espeak("de/1e/25ec5ab07528c0fbb215a61800a38eca05c8a99445515a02d7fa5debcb32/espeakng_loader-0.2.4-py3-none-manylinux_2_17_x86_64.manylinux2014_x86_64.whl", 10078484, "08721baf27d13d461f6be6eed9a65277e70d68234ff484fd8b9897b222cdcb6d");
const ESPEAK_MAC = espeak("a8/26/258c0cd43b9bc1043301c5f61767d6a6c3b679df82790c9cb43a3277b865/espeakng_loader-0.2.4-py3-none-macosx_11_0_arm64.whl", 9892565, "d27cdca31112226e7299d8562e889d3e38a1e48055c9ee381b45d669072ee59f");
const ESPEAK_MAC_X64 = espeak("f8/92/f44ed7f531143c3c6c97d56e2b0f9be8728dc05e18b96d46eb539230ed46/espeakng_loader-0.2.4-py3-none-macosx_10_12_x86_64.whl", 9938387, "b77477ae2ddf62a748e04e49714eabb2f3a24f344166200b00539083bd669904");
export const DEFAULT_AUDIOCPP_BINARIES = [
  acRow("windows", "cuda12", "audio-v0.9.4-jv.7-bin-windows-x64-cuda12.4.zip", 472292400, 1235060919, "574ebc0e7a7e4dc3b91e3fcbde4eb78ae31b5952d3fee2540f1d309521f16d0b",
    { ...acCudart("audio-v0.9.4-jv.7-cudart-windows-x64-cuda12.4.zip", 607273675, 865923072, "de67f0466bb9eeac20e91bd0824fb3ef6421626ea2f7b1f231a9816f529137ed"), extras: ESPEAK_WIN }),
  acRow("windows", "cuda13", "audio-v0.9.4-jv.7-bin-windows-x64-cuda13.3.zip", 283700229, 352541367, "066b6182b7b39084256340847be617a8fcefc4375ea0856ce2f86155df70d2a2",
    { ...acCudart("audio-v0.9.4-jv.7-cudart-windows-x64-cuda13.3.zip", 575457454, 768815552, "f68ff449d3fd6046c5abaa259c043732aeac25029ab127532b77aa5ba3f0a723"), extras: ESPEAK_WIN }),
  acRow("windows", "vulkan", "audio-v0.9.4-jv.7-bin-windows-x64-vulkan.zip", 88662199, 261459255, "d4f59b65e254f40a9aedd14f4c46ee1d6b68ac8f1ce0c4cc155b85afc76d62f6", { extras: ESPEAK_WIN }),
  acRow("windows", "cpu", "audio-v0.9.4-jv.7-bin-windows-x64-cpu-portable.zip", 36688273, 88082743, "55b484bdfa1cce9bf535e567f3d03459c337d843bd5eed4866ac722d431a002d", { extras: ESPEAK_WIN }),
  acRow("linux", "vulkan", "audio-v0.9.4-jv.7-bin-ubuntu-x64-vulkan.tar.gz", 121987726, 0, "f7bb9b63c0b624266c2470465fafae18de3844b0c3c7bab45397cb1edbed9acd", { extras: ESPEAK_LINUX }),
  acRow("linux", "cpu", "audio-v0.9.4-jv.7-bin-ubuntu-x64-cpu-portable.tar.gz", 75164227, 0, "b97e66e79a5cebfd224fc9477331abb8d1b4f44ad690ce13ff09114f04ed9bdf", { extras: ESPEAK_LINUX }),
  acRow("macos", "metal", "audio-v0.9.4-jv.7-bin-macos-arm64-metal.tar.gz", 41478871, 0, "df6cb378320e72779464436a17833f033e4b4b21da793e5b4c065bd3dff5ff71", { extras: ESPEAK_MAC, requires: { arch: "arm64" } }),
  acRow("macos-x64", "metal", "audio-v0.9.4-jv.7-bin-macos-x64-metal.tar.gz", 43934306, 0, "380466d0c1d5ff4876a9bd995f11a1a248f4c25651f60bc07684c536e20217ed", { extras: ESPEAK_MAC_X64, requires: { arch: "x64" } }),
];
// What an audio.cpp install leaves out of its archive, by the file's ending: the release ships upstream's Python reference
// scripts (tools/…), which the app never runs, and the family keeps no Python (2026-10-08; JustVoice's runtime.install —
// round E, B8).
export const AUDIOCPP_DROP_FILES = Object.freeze([".py"]);
// The runtime's add-ons — installed when the user asks, kept across builds (`<runtime folder>/_addons`). The Japanese
// dictionary: MeCab reads UniDic (unidic-lite 1.0.8, PyPI's sdist — its dictionary folder and licences only) for Kokoro's
// Japanese voices and Chatterbox Japanese; installing it restarts the speech processes (AUDIOCPP_UNIDIC_DIR). Sizes measured
// by JustVoice (2026-10-03): 47,356,746 bytes down, 260,467,176 installed.
export const AUDIOCPP_ADDONS = Object.freeze([
  Object.freeze({
    id: "unidic",
    name: "Japanese dictionary (UniDic)",
    url: "https://files.pythonhosted.org/packages/55/2b/8cf7514cb57d028abcef625afa847d60ff1ffbf0049c36b78faa7c35046f/unidic-lite-1.0.8.tar.gz",
    sha256: "db9d4572d9fdd4d00a97949d4b0741ec480ee05a7e7e2e32f547500dae27b245",
    bytes: 47356746,
    installedBytes: 260467176,
    archive: "tar.gz",
    take: "unidic-lite-1.0.8/unidic_lite/dicdir",
    also: Object.freeze(["unidic-lite-1.0.8/LICENSE", "unidic-lite-1.0.8/LICENSE.unidic"]),
    into: "unidic-lite-1.0.8",
    check: "dicrc",
  }),
]);
// The first build that has each fork feature (JustVoice's release.js FEATURES): an older build on disk refuses the feature
// by name instead of failing inside. Builds in order, oldest first.
export const AUDIOCPP_BUILDS_IN_ORDER = Object.freeze(["v0.9.0", "v0.9.0-jv.1", "v0.9.0-jv.4", "v0.9.0-jv.5", "v0.9.2-jv.6", "v0.9.4-jv.7"]);
export const AUDIOCPP_FEATURES = Object.freeze({
  voxcpm2_transcript: "v0.9.0-jv.1",
  voice_pack: "v0.9.0-jv.4",
  inline_ipa: "v0.9.0-jv.4",
  turbo_clone: "v0.9.0-jv.4",
  chatterbox_he_ru_zh: "v0.9.0-jv.4",
  japanese: "v0.9.0-jv.4",
  model_management: "v0.9.0-jv.4",
});
// The speech runtime's settings (JustVoice's SpeechRuntimeSettings, models.js): seeded runner_setting rows
// `<name>:audiocpp`, editable on its tab — the family's rule for every value a user might change.
export const DEFAULT_AUDIOCPP_SETTINGS = Object.freeze({
  backend: "auto", // "auto" = this machine's choice; cuda | vulkan | cpu | metal pins that build
  gpu: 0, // which card (audio.cpp's `device`)
  cpu_threads: 0, // the CPU process's threads; 0 = this machine's physical cores
  cpu_min_realtime: 2.0, // "fast enough on the CPU" for Auto: seconds of audio per second of work
  spill_mb: 256, // Windows: shared-memory growth (MB) past which a card load counts as spilled
  runaway_s_per_char: 0.5, // a runaway line: longer than this per character …
  runaway_min_s: 30.0, // … and than this — the process that ran it no longer sets the model's price
  card_margin_mb: 512, // the headroom a speech model is held to on the card
  gpu_threads: 4, // the card process's CPU threads (text, sampling)
  start_timeout_s: 60.0, // how long a process may take to come up
  request_timeout_s: 900.0, // how long one request may run — a line, a model load
});
// How the runtime's tab shows four of those settings (round E, G8 — JustVoice's runtime row's controls): the build from
// this machine's own rows, the card by name (only where there is more than one), the CPU threads "of" this machine's
// physical cores, and the card-overflow limit only where a process's shared graphics memory can be read (NVIDIA on
// Windows). `choices`, `of` and `shownWhen` name a fact of this machine runtimes.js settingsUiOf reads; a setting not
// named here is a number or text box by its default's type.
export const AUDIOCPP_SETTINGS_UI = Object.freeze({
  backend: Object.freeze({ control: "select", choices: "backends" }),
  gpu: Object.freeze({ control: "select", choices: "gpus", shownWhen: "several-gpus" }),
  cpu_threads: Object.freeze({ control: "number", of: "physical-cores" }),
  spill_mb: Object.freeze({ control: "number", shownWhen: "shared-memory-read" }),
});

// FFmpeg, the family's video and audio tool (JustDirect's joins and WebM-to-MP4, LatentSync's frames, JustVoice's mastering
// — the kit's TASKS, "JustDirect's six decisions", item 5, the user's "5 your rec", 2026-11-06): a pinned 9.0.2 build per
// platform, downloaded on demand and checked by SHA-256 like an engine build, never bundled (RESEARCH §13). Windows:
// gyan.dev's essentials zip (ffmpeg.org links it; its GitHub copy GyanD/codexffmpeg) — ffmpeg, ffprobe and ffplay.
// macOS and Linux: Martin Riedl's release zips (ffmpeg.martin-riedl.de; signed on macOS), ffmpeg alone. All GPL-3.0
// builds (H.264 needs libx264). Sizes and SHA-256s: GitHub's API and the site's .sha256 files; unpacked sizes summed
// from each zip's central directory (2026-11-06). `settings.path`: the user's own FFmpeg, used instead when set.
export const DEFAULT_FFMPEG_BUILD = "9.0.2";
const RIEDL = "https://ffmpeg.martin-riedl.de/download";
const ffRow = (platform, url, bytes, unpacked, sha256, extra = {}) => ({
  platform,
  gpu: "cpu",
  source: url.startsWith("https://github.com/") ? "github" : "web",
  asset_url: url,
  asset_bytes: bytes,
  asset_unpacked_bytes: unpacked,
  sha256,
  server_exe: platform === "windows" ? "ffmpeg.exe" : "ffmpeg",
  ...extra,
});
export const DEFAULT_FFMPEG_BINARIES = [
  ffRow("windows", "https://github.com/GyanD/codexffmpeg/releases/download/9.0.2/ffmpeg-9.0.2-essentials_build.zip", 114768076, 329221735, "60f467265b1e312373dbcd92200c2618a74850f98d3d078e94296bb3fa2047ba"),
  ffRow("macos", `${RIEDL}/macos/arm64/1789931890_9.0.2/ffmpeg.zip`, 28395699, 66332880, "c8ed4c4e6978a03c485edbfe4e0a5dc2380f8a30bba5150531b31b094492d924", { requires: { arch: "arm64" } }),
  ffRow("macos-x64", `${RIEDL}/macos/amd64/1789931006_9.0.2/ffmpeg.zip`, 33816391, 94769296, "7c6b4125b191cbf773832dc51f424cf2b6bb7da43007d1e066f95909e47cacd4", { requires: { arch: "x64" } }),
  ffRow("linux", `${RIEDL}/linux/amd64/1789931100_9.0.2/ffmpeg.zip`, 33326445, 91342624, "fa8ecf4abbd290d98f7d188b8649cc6b391ae209a98452be955a15aab1909d7f", { requires: { arch: "x64" } }),
  ffRow("linux-arm64", `${RIEDL}/linux/arm64/1789931697_9.0.2/ffmpeg.zip`, 28753826, 59994536, "93a76ae90db5474eecdf951a729857c64f3de23567228d6a7d5e6e8e3cd1021b", { requires: { arch: "arm64" } }),
];
export const DEFAULT_FFMPEG_SETTINGS = Object.freeze({ path: "" });
// a staged build must answer `-version` (exit 0) before it replaces the one on disk
export const FFMPEG_PROBE_ARGVS = Object.freeze([Object.freeze(["-version"])]);

// Motion capture (just-mocap — the user's plan of 2026-11-07, "go for it all complete all testing then let me know"; the
// engine's docs/plans/2026-11-07-non-commercial-option.md, "M3 build design"): the build is Astral's uv
// (github.com/astral-sh/uv, MIT/Apache-2.0; its release's own .sha256), which makes the engine's Python environments
// from the engine's hash-locked lists (runner/mocap.js MOCAP_SETUP). Its extras: the engine's source (just-mocap at a
// pinned commit), GEM-X's (NVlabs/GEM-X, Apache-2.0 code) and ComfyUI's (comfyanonymous/ComfyUI, GPL-3.0, run as its
// own process for SAM 3D Body) at the commits the engine was measured with, YOLOX's person detector as GEM-X's docs
// name it (OpenMMLab's ONNX archive, Apache-2.0) and MediaPipe's face landmarker (Google, Apache-2.0). Windows x64 with
// an NVIDIA card only: the one platform it was measured on (Linux and macOS rows are open work). SHA-256s and sizes:
// GitHub's archives and Astral's .sha256, downloaded and hashed 2026-11-08; unpacked: a whole build as the kit's install
// made it, 7.17 GB (2026-11-08: both environments, uv's cache linked into them, the Python, the sources), rounded up.
// Its longest file path is 155 characters inside the build's folder (torch's headers), so a data folder whose path is
// over about 75 characters needs Windows' long paths turned on.
// A new engine commit is a new build tag (r<n>-<commit>), so an install made before it is offered the update.
// r7 (2026-11-08): each step says when it starts ({step, started: true}), so the progress names the step running
// (progressTracker); the engine's locked lists are unchanged since r6, so the setup's download is too.
export const DEFAULT_MOCAP_BUILD = "r7-c7bad04";
const MOCAP_ENGINE_COMMIT = "c7bad0480b6a6eda34219759ad60b15d95c2d362";
const GEMX_COMMIT = "20555befe2fbbe5b2015e1fff7ff214dc18ea9d6";
const COMFYUI_COMMIT = "426f5eea52a7ece1dd599fff4cb6cd1f352ddd24";
const MOCAP_EXTRAS = [
  { name: "the motion capture engine", url: `https://github.com/delebash/just-mocap/archive/${MOCAP_ENGINE_COMMIT}.zip`, sha256: "251e21482106ceb9b0a6ed354b2b6b4174da1c5d6b04373f75c096b07f0ea6c7", bytes: 431220, archive: "zip", take: `just-mocap-${MOCAP_ENGINE_COMMIT}`, into: "engine", check: "bench/mocap.js" },
  { name: "GEM-X", url: `https://github.com/NVlabs/GEM-X/archive/${GEMX_COMMIT}.zip`, sha256: "ea5882b5814fa1ef34398e8b455854decd72d6728971d2c216439d4131f92db0", bytes: 71637425, archive: "zip", take: `GEM-X-${GEMX_COMMIT}`, into: "gemx", check: "pyproject.toml" },
  { name: "ComfyUI", url: `https://github.com/comfyanonymous/ComfyUI/archive/${COMFYUI_COMMIT}.zip`, sha256: "01f381c8330f5c5bec9bd3d4c651e8b53b45ffb70020b9e1e947fc63f93a1548", bytes: 13595371, archive: "zip", take: `ComfyUI-${COMFYUI_COMMIT}`, into: "comfyui", check: "main.py" },
  {
    name: "YOLOX person detector (Human-Art)",
    url: "https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/yolox_x_8xb8-300e_humanart-a39d44ed.zip",
    sha256: "1c6fccc5cd450eb563b1fe4eba13c9bdf9ea8263b6ae1cb3ada765aa4ebea2c7",
    bytes: 368200375,
    archive: "zip",
    take: "20230928/yolox_onnx/yolox_x_8xb8-300e_humanart-a39d44ed",
    skipExt: [".jpg"],
    into: "yolox",
    check: "end2end.onnx",
  },
  {
    name: "MediaPipe face landmarker",
    url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    sha256: "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
    bytes: 3758596,
    archive: "file",
    file: "face_landmarker.task",
    into: "face",
  },
  // the Live tab's models, loaded by the window (MediaPipe Tasks for the web): Pose Landmarker full, the one the live
  // solver was scored with (just-mocap RESEARCH.md) — Google publishes it under float16/1 and float16/latest, and the
  // scored file is latest's, so its SHA-256 is what pins it (another file there would be refused) — and Hand Landmarker
  {
    name: "MediaPipe pose landmarker (full)",
    url: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
    sha256: "4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad",
    bytes: 9398198,
    archive: "file",
    file: "pose_landmarker_full.task",
    into: "pose",
  },
  {
    name: "MediaPipe hand landmarker",
    url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
    bytes: 7819105,
    archive: "file",
    file: "hand_landmarker.task",
    into: "hand",
  },
];
export const DEFAULT_MOCAP_BINARIES = [
  {
    platform: "windows",
    gpu: "cuda12",
    source: "github",
    asset_url: "https://github.com/astral-sh/uv/releases/download/0.12.0/uv-x86_64-pc-windows-msvc.zip",
    asset_bytes: 18813141,
    // uv and what it makes (measured 7.17 GB, above)
    asset_unpacked_bytes: 8_000_000_000,
    sha256: "68200e25de594df92387186bbfb9d9df606ec1d87efaa0ae0c7f690970e53db6",
    server_exe: "uv.exe",
    requires: { arch: "x64" },
    extras: MOCAP_EXTRAS,
  },
];
// What the engine's setup downloads: the Python packages of both locked lists as `uv pip sync` takes them on Windows x64
// (each package's one wheel for CPython 3.12 win_amd64 among its locked hashes, sized from PyPI's JSON API and PyTorch's
// index: 3,718,477,506 bytes — PyTorch alone 2,602,768,778) and the managed CPython 3.12.9 (python-build-standalone's
// install_only_stripped archive, 21,175,541 bytes), measured 2026-11-08 for just-mocap's main-windows.lock and
// face-windows.lock. Measure again when the locks change.
export const MOCAP_SETUP_DOWNLOAD_BYTES = 3_718_477_506 + 21_175_541;
// a staged uv must answer `--version` before it replaces the one on disk
export const MOCAP_PROBE_ARGVS = Object.freeze([Object.freeze(["--version"])]);

// The engine's models, as runtime_model rows an app lists in installLlm's `runtimeModels` (the kit's, so every app that
// mounts the Mocap screen has the same ones): each a pinned Hugging Face file set, every SHA-256 the Hub's own at that
// revision and the measured files' (2026-11-08). `slot` is the file's place in the engine: `gemx:<path>` inside GEM-X's
// folder (GEM-X's docs/PRETRAINED_MODELS.md layout), `sam` and `detr` the two models ComfyUI loads for the finger step.
// The card figure is a whole take's measured peak (about 4.7–6.4 GB on an 8 GB card — runtimes.js `mocap`).
const hfFile = (slot, repo, revision, path, bytes, sha256) => ({ slot, repo, revision, path, bytes, sha256 });
const GEMX_HF = "4fce057963671fd95cd4154297944397e7b5a9a0";
const SOMA_HF = "d281db2d01553f7230c56e764cec00fe27ef23f7";
export const MOCAP_MODELS = Object.freeze([
  {
    runtime: "mocap",
    id: "gemx-body",
    name: "GEM-X body and motion",
    license: "NVIDIA Open Model License",
    peakVramMb: 6600,
    files: [
      hfFile("gemx:weights/body_s240000.ckpt", "nvidia/GEM-X", GEMX_HF, "body_s240000.ckpt", 3538753341, "e244d27f2834eb6382c5f6b9cbf2a38681b685514a1b2e86f8f3d2592d614959"),
      hfFile("gemx:weights/body_config.json", "nvidia/GEM-X", GEMX_HF, "body_config.json", 1086, "61c29c72b93f88789ecb7beb21c526c78e92e24ffbce91d91e51984272b26368"),
      hfFile("gemx:weights/vitpose.pth", "nvidia/GEM-X", GEMX_HF, "vitpose.pth", 3388483384, "8e3eec71dbd6bb745eba8c6debe3e4b97bcfd1d01f300099f2eedf50b9a80c8e"),
      hfFile("gemx:weights/motion_native77_e774_s292175.ckpt", "nvidia/GEM-X", GEMX_HF, "motion_native77_e774_s292175.ckpt", 187134331, "c7790f4587e518bcea40cb8281c9be2233d37f6caa668835462542760dcf82aa"),
      hfFile("gemx:weights/motion_stats_raw.npz", "nvidia/GEM-X", GEMX_HF, "motion_stats_raw.npz", 21320, "b7719b634e0fc1f001005605d117d77448c8d4a110923149df58529c68112ed6"),
    ],
  },
  {
    runtime: "mocap",
    id: "soma",
    name: "SOMA body model",
    license: "Apache-2.0",
    files: [
      hfFile("gemx:assets/soma/SOMA_neutral.npz", "nvidia/SOMA-X", SOMA_HF, "SOMA_neutral.npz", 26608121, "5829af4a5333abdba5ad449360b868faacee99d395971e62f35c0e7169432b63"),
      hfFile("gemx:assets/soma/SOMA_template_rig.usda", "nvidia/SOMA-X", SOMA_HF, "SOMA_template_rig.usda", 28306038, "a952cb7bdf4ccd801e355d53122d395b985b69d0d9181439edad5081bb171856"),
      hfFile("gemx:assets/soma/SOMA_procedural_transforms.json", "nvidia/SOMA-X", SOMA_HF, "SOMA_procedural_transforms.json", 20045, "9853e19ab51625ffaa7d9e7ccf0e443272c2740837604e6bacd66604e8edf509"),
      hfFile("gemx:assets/soma/correctives_model.pt", "nvidia/SOMA-X", SOMA_HF, "correctives_model.pt", 70549157, "411d061a651051a7a4ec941543495d35eac21e5a7a69c8ce042b89cd12772a43"),
      hfFile("gemx:assets/soma/SOMAHand.npz", "nvidia/SOMA-X", SOMA_HF, "SOMAHand.npz", 993833, "233e9225c1da05c6a3dd98107b9f027f2366e3b972bbe67e0d164e5d28619fff"),
      hfFile("gemx:assets/soma/MHR/mhr_model_lod1.pt", "nvidia/SOMA-X", SOMA_HF, "MHR/mhr_model_lod1.pt", 696110248, "352e271a6c42729c68554ceaea0c955e866970160c31e35506d782dc0f7377bc"),
      hfFile("gemx:assets/soma/MHR/base_body_lod1.obj", "nvidia/SOMA-X", SOMA_HF, "MHR/base_body_lod1.obj", 2277452, "e8bbb3f3681d76737635c10a9e6f6a058ad3d9be5a75547f84a578cea572e916"),
      hfFile("gemx:assets/soma/MHR/SOMA_wrap_lod1.obj", "nvidia/SOMA-X", SOMA_HF, "MHR/SOMA_wrap_lod1.obj", 1816801, "9ab7a2328d5b026c17ef1d09ed692ffeb68f96d3fc74970cba72e667dbe0f728"),
    ],
  },
  {
    runtime: "mocap",
    id: "sam-3d-body",
    name: "SAM 3D Body (fingers)",
    license: "SAM License",
    files: [hfFile("sam", "Comfy-Org/sam-3d-body", "7c974aea58e062252a6cb5b6f9b7f639d545b729", "detection/sam_3d_body_dinov3_bf16.safetensors", 2830737652, "59fa45200c504c5b56625004d7d3385daf48c616613e88099e43bf83b3e249cf")],
  },
  {
    runtime: "mocap",
    id: "rt-detr",
    name: "RT-DETR person boxes",
    license: "MIT",
    files: [hfFile("detr", "Comfy-Org/SDPose", "acb43fbe8142b54d9ebd52b720b81dd4e14c8d81", "diffusion_models/rt_detr_v4-x-hgnet_fp32.safetensors", 247790660, "1ba4a7794c2f8b176327c887ba38fbe0f977049cbef149960288aa923d0239f3")],
  },
]);
