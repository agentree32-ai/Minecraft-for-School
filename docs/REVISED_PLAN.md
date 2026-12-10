# Revised Assessment and Plan (after the project decisions of 2026-12-10)

Status: **proposal. No implementation has started.** This document supersedes the architecture
recommendation in `FEASIBILITY_REPORT.md`. That report's analysis of the 26.4 files remains accurate.

---

## 1. Decisions as given

| # | Decision | Effect on the plan |
|---|---|---|
| 1 | Students do **not** supply their own Minecraft files. The website must provide everything | Changes the legal position (see §2) |
| 2 | Chrome on macOS → Firefox on macOS → Safari, on managed MacBooks without admin rights | Adopted (§5) |
| 3 | Relay/game server approved; singleplayer first | Adopted (§4) |
| 4 | Local reference capture from the real game approved | Only useful for the licensed route (§3, Route A) |
| 5 | One-day CheerpJ experiment approved | Recommended to skip (§2.3) |
| 6 | Own accounts using Supabase Auth, with no Microsoft login | Adopted (§4.4) |
| 7–9 | Faithful 26.4 feature priorities, school-MacBook performance, sandbox-first milestone | Adopted for the engine. The *faithful-to-26.4* part cannot be delivered (§2) |

## 2. Licensing and distribution constraints

### 2.1 What the requirement means legally

The requirement is "students visit our website, log in, and play Minecraft 26.4 as faithfully as possible, with the
game files loaded automatically and no student owning or supplying a copy." In practice, the website would serve
Mojang's copyrighted textures, models, sounds, music, language files and data files to people without a Minecraft
licence. That is **distribution**, and Minecraft's EULA, Mojang's Usage Guidelines and copyright law do not permit it:

- The EULA (referenced in `META-INF/LICENSE` of the supplied JAR) forbids distributing the game or its assets,
  and anything derived from them, except as Mojang explicitly allows.
- The Usage Guidelines allow fan creations to use *some* elements in specific ways. They do not allow
  hosting the game's assets so that people who haven't bought it can play.
- Using the original files of a TLauncher install as the source does not change this.
- The free/educational setting does not create an exception. It raises the stakes, because the school would be the
  distributor and the site would run on school-managed devices and networks.
- Precedent: browser ports that took this approach (Eaglercraft and its forks) received DMCA takedowns. School
  web filters commonly block them, so a site like this is also likely to be blocked on the very devices it targets.

There is **no legitimate way to host Minecraft 26.4's assets yourself** for unlicensed students. The only
legitimate source is a licence from Microsoft/Mojang (see Route A).

### 2.2 "Faithful recreation" without the files

Replacing the files with look-alike redraws (same block set, same mobs, same UI, same world generation, same
sounds re-recorded) is still a recreation of Minecraft's protected expression, with the same problem. **I can't
build that.** That covers the Minecraft name, its characters and mobs, its art and sound design, its exact
content set (recipes, structures, loot), and its look.

What *is* fine and buildable is an **original game in the same genre**: a voxel sandbox with mining,
building, crafting, survival, procedural terrain and multiplayer. These game mechanics are common
to the genre and are not anyone's property. Route B below is that.

### 2.3 CheerpJ experiment

The experiment was meant to see whether the real JAR could run in the browser. Under the new requirement, any
positive result could only be deployed by serving Mojang's JAR to unlicensed students. The outcome therefore cannot change the
plan, and I recommend **not spending the day on it**. (Technically the expected answer was "not viable" anyway: the
JAR is Java 25 bytecode with an SDL3/OpenGL 3.3/Vulkan renderer, FFM native calls and a multi-GB integrated server.)

### 2.4 Local reference data

Capturing chunks, physics traces and so on from the real game was only useful for proving bit-exact fidelity to 26.4.
Route B does not aim to replicate 26.4, so this capture is not needed. Nothing from your installation has been
committed, and the repository's `.gitignore` blocks Mojang files.

## 3. The two legitimate routes

### Route A: actual Minecraft, licensed for schools (if "real Minecraft" is the goal)

**Minecraft Education** is Microsoft's licensed product for schools. It runs on macOS and is licensed per
school or student, often through existing Microsoft 365 Education agreements. It includes multiplayer within the class, teacher
tools, and lesson content. The trade-offs against your requirements:

- It is installed by **school IT through device management (MDM)**, not by students. That fits "students can't install
  anything", because IT deploys it.
- It uses Microsoft (school) accounts, not your own Supabase accounts.
- It is Bedrock-based Minecraft, not Java Edition 26.4.

This is the only way students get the authentic game. It is a procurement/IT task, not an engineering one.

### Route B: our own browser voxel sandbox (what I can build)

An original browser game with its own name, art, sounds and content. It runs from your website with no installs, uses
Supabase accounts, has persistent profiles and worlds, and later adds multiplayer rooms. It can implement the *mechanics*
you prioritised, as original designs:

- 3D voxel rendering
- rich procedural terrain with biomes, caves and structures
- chunk streaming
- first-person movement with proper swept-AABB collision
- breaking and placing blocks
- inventory, hotbar and crafting
- lighting with day/night
- mobs
- survival (health/hunger)
- multiplayer

It **will not look or play identically to Minecraft 26.4**, and I won't present it as if it does. Fidelity targets become
"high-quality, consistent, well-tested mechanics", not "matches vanilla".

**Assets for Route B** (all hosted by you, so the site loads with no uploads):
- Option 1: original pixel-art textures and sounds, made by students (a good school project in itself) or commissioned.
- Option 2: openly licensed packs (for example CC0 voxel/texture/sound packs such as Kenney's). Each pack's licence must be checked,
  and **packs that are redraws of Minecraft textures must be avoided**, because many "free Minecraft-style" packs are.
- An `assets/LICENSES.md` records the source and licence of every file.

The rest of this document describes Route B.

## 4. Architecture (Route B)

```
 Browser (school MacBook, no installs)
 ┌───────────────────────────────────────────────────────────────┐
 │ Web app shell: login/register (Supabase JS), profile, world list│
 │ ┌──────── main thread ────────┐   ┌──── Worker: sim ─────────┐ │
 │ │ Renderer (WebGL2; WebGPU    │◀─▶│ World + chunks, ticking   │ │
 │ │ later), input, audio, HUD/UI│msg│ physics, entities, inv.   │ │
 │ └─────────────────────────────┘   └───────▲──────────────────┘ │
 │                         ┌──── Worker pool ┴───────────────┐    │
 │                         │ terrain gen · meshing · lighting │    │
 │                         └──────────────────────────────────┘    │
 │  IndexedDB/OPFS: asset cache + local world cache                │
 └───────────────▲───────────────────────────────▲────────────────┘
        HTTPS (static│assets, CDN)         wss:// │ (multiplayer, phase 7+)
 ┌───────────────┴───────────┐   ┌───────────────┴──────────────────┐
 │ Static hosting/CDN         │   │ Game server (Node, TypeScript)    │
 │ app bundle + our assets    │   │ same sim code as the Worker,      │
 └────────────────────────────┘   │ authoritative rooms, JWT-verified │
 ┌────────────────────────────┐   └───────────────▲──────────────────┘
 │ Supabase: Auth, Postgres    │◀─────────────────┘ saves, profiles
 │ (profiles, worlds, chunk    │
 │ deltas), Storage, RLS       │
 └────────────────────────────┘
```

### 4.1 Key decisions

1. **One simulation codebase, two hosts.** The game rules live in a TypeScript `sim` package with no DOM access. Singleplayer
   runs it in a Web Worker. Multiplayer runs the *same* code on a Node server, which is authoritative. The client talks to
   either through the same message protocol, so adding multiplayer swaps the transport instead of rewriting the engine.
2. **Fixed 20 Hz simulation tick, decoupled from rendering.** It is deterministic (seeded RNG, no `Math.random` in
   sim) and supports client-side prediction with server reconciliation.
3. **Compact chunk storage.** 16³ sections with palettes in typed arrays, light in nibble arrays, and `ArrayBuffer`
   transfer between Workers. Saves store only *modified* chunks, as deltas from the seed, which keeps database size and
   network use small.
4. **Renderer for weak GPUs.** WebGL2 baseline, greedy-ish meshing with per-face culling, packed vertex
   format (about 8 bytes per vertex), texture array instead of atlas bleeding, frustum and occlusion culling, an adaptive render
   distance and resolution scale. WebGPU is an optional later backend.
5. **Minimal dependencies.** TypeScript, Vite, Vitest, `@supabase/supabase-js`, and `ws` on the server. No game
   framework, since the engine is the project.

### 4.2 Repository layout (proposed)

```
packages/
  sim/        world, chunks, terrain gen, physics, entities, inventory, crafting (pure TS, tested)
  client/     renderer, input, audio, UI, Worker hosts, net client
  server/     Node multiplayer server (phase 7+)
  protocol/   message types + binary codec shared by client/server
assets/       our original/openly-licensed assets + LICENSES.md
supabase/     SQL migrations, RLS policies
docs/
```

### 4.3 Multiplayer (later phases)

- **Server-authoritative** rather than a pure relay. A dumb relay would let any client edit anyone's world. The server validates
  movement and block edits and broadcasts deltas.
- Private rooms with join codes, usernames from Supabase profiles, and shared persistent worlds.
- Game modes are rule-sets on the server (creative, survival, team modes).
- Transport is binary WebSocket over **wss:// on port 443**. That is the most reliable path through school filters. WebRTC/UDP is
  often blocked.

### 4.4 Accounts (Supabase)

- **Supabase Auth** handles password hashing, sessions and rate limiting. We don't store passwords ourselves.
- **Username login.** Supabase Auth natively identifies users by email or phone. Students without email can be supported by
  mapping `username` → an internal address on a domain you control (for example `username@students.<yourdomain>`), with
  email confirmation off. A `profiles` table holds the unique username. Teacher-run password resets are needed in that case.
- **Row Level Security** on every table, so students can read and write only their own profile and saves, and room-member worlds.
- The game server verifies Supabase JWTs and writes saves with a service role key held only on the server.
- **Student data.** Usernames and play data of minors fall under school data-protection rules (GDPR / UK GDPR /
  FERPA/COPPA depending on country). You'll likely need your school's approval, a data processing agreement with Supabase
  (choose an EU region if applicable), minimal data collection, and a deletion process. I can draft the technical side; the
  policy decision is the school's.

## 5. Browser and school-MacBook constraints

| Area | Status on macOS | Plan |
|---|---|---|
| WebGL2 | Chrome, Firefox and Safari 15+ all support it | Baseline renderer |
| WebGPU | Chrome supports it on macOS. Safari ships it in recent versions (macOS 26 era). Firefox on macOS is newer/rolling out, so verify on the actual school images | Optional later backend, never required |
| WebAssembly | Universal. **WASM threads/SharedArrayBuffer** need cross-origin isolation (COOP/COEP headers on our host) | Plain Workers + transferables first. Isolation is enabled only if needed |
| Hardware acceleration | MDM can disable it (for example Chrome's `HardwareAccelerationModeEnabled` policy), which drops WebGL to software rendering | Detect on startup (`WEBGL_debug_renderer_info` / failIfMajorPerformanceCaveat) and show a clear message for IT |
| Memory | Practical per-tab limits are well below 4 GB. Many school Macs have 8 GB shared with the GPU | Target **< 1 GB** total. Adaptive render distance (default ~8 chunks) |
| Storage | IndexedDB/OPFS work. **Safari can evict site data after ~7 days without a visit**, and managed profiles may wipe data at logout | Local storage is only a cache. **Supabase is the source of truth** for saves |
| Pointer Lock / fullscreen | Supported. Requires a user click. Esc always exits (cannot be overridden) | Design UI around it |
| Audio | Autoplay blocked until a user gesture | Start audio on the "Play" click |
| Network filters | GoGuardian, Securly, Lightspeed and similar categorise "games" and are often set to block them. Some filters intercept TLS or WebSockets | **Get IT to allow-list the domain(s) before roll-out.** Use only HTTPS/wss on 443, and one or two domains |
| Chromebook-style restrictions (extensions, devtools) | Not needed | None |

## 6. Feasibility: what quality is realistic

**Realistic on school MacBooks (Route B):**
- A smooth 60 fps voxel world at 8–12 chunk render distance on Apple Silicon. Intel MacBook Airs need lower distances.
- Varied biome-based procedural terrain with caves.
- Accurate swept-AABB collision.
- Smooth lighting with ambient occlusion and day/night.
- Inventory and crafting, a moderate set of mobs with simple AI, and survival mechanics.
- Small-room multiplayer of roughly 2–20 players per room on a modest server.

**Hard or unrealistic:**
- Feature parity with a full AAA-scale sandbox (hundreds of blocks with behaviours, redstone-like logic, dozens of
  complex mobs) is years of work for a small team. Scope must be chosen deliberately.
- Very large render distances, and many players in one world on low-end machines.

## 7. Phased roadmap (Route B)

Each phase ends with automated tests (Vitest for `sim`; Playwright smoke/perf tests in Chrome, Firefox and WebKit) and a docs
update.

| Phase | Deliverable | Exit criteria |
|---|---|---|
| **0. Foundations** | Monorepo, Vite/TS/Vitest/Playwright, CI, asset pipeline with licence manifest, device capability check page | Loads in Chrome/Firefox/Safari on a school Mac. Capability report shows WebGL2, memory and storage |
| **1. Accounts** | Supabase project, migrations, RLS, register/login/logout, profiles, teacher-reset flow | Auth e2e tests. RLS tests confirm students cannot read others' data |
| **2. World core + rendering** | Chunk/section storage, seeded terrain v1 (height, biomes, caves), Worker meshing, WebGL2 renderer, chunk load/unload | Stable fps at default distance on the lowest-spec school Mac. Memory under budget |
| **3. Playable sandbox (first milestone)** | First-person controller, swept-AABB collision, raycast, break/place, hotbar, local + cloud save | Collision/physics unit tests. Playable session with saves restored after re-login |
| **4. Lighting & environment** | Sky/block light propagation in Workers, AO, day/night, fog, water | Lighting unit tests. No seams at chunk borders |
| **5. Inventory & crafting** | Inventory UI, item stacks, crafting grid with our recipe data | Recipe and inventory tests |
| **6. Entities & survival** | Entity system, drops, health/hunger/damage, first mobs, spawning | Behaviour tests per mob |
| **7. Multiplayer** | Node server running `sim`, rooms with join codes, movement/block sync, shared persistent worlds | Multi-client Playwright tests, latency/bandwidth measured |
| **8. Modes & polish** | Game modes, audio, settings, accessibility, teacher admin | Classroom pilot |

## 8. Main risks

1. **School network filtering.** This is the most likely reason the game doesn't load at all. Mitigation: IT allow-listing before the pilot.
2. **Low-end GPUs or disabled hardware acceleration.** Mitigation: detection, adaptive quality, and a minimum-spec test machine from the school.
3. **Scope creep toward "everything Minecraft has".** Mitigation: phase gates and a written feature list per phase.
4. **Student data protection.** Mitigation: school sign-off and a minimal-data design.
5. **Asset licensing hygiene.** Mitigation: a licence manifest and no Minecraft-derived packs.
6. **Multiplayer cheating/abuse.** Mitigation: server authority, rate limits, room codes, and teacher moderation tools.
