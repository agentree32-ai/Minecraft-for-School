# Minecraft Java Edition 26.4: Browser Port Technical Feasibility Report

Status: **assessment only. No game code has been written.** Implementation waits for approval.
Date: 2026-12-10

All figures below come from inspecting the supplied files directly: hash verification, JAR listing, bytecode inspection, and running Mojang's own data generator. They are not estimates.

---

## 0. Summary

* The supplied **26.4 client is genuine and complete for Windows**. The JAR's SHA-1 matches Mojang's manifest, all 5,404 asset objects are present with the right sizes, and every library needed on Windows is present.
* The JAR is **not obfuscated**. The class names are readable (`net.minecraft.world.level.chunk.LevelChunk`, etc.), so the architecture can be studied precisely.
* **Running the original JAR unchanged in a browser is not realistic for 26.4.** It is Java 25 bytecode (class major 69). It renders through a new abstraction (`com.mojang.renderpearl`) with OpenGL and Vulkan backends behind LWJGL native libraries. It uses the Foreign Function & Memory API (`java.lang.foreign`) in 25 classes, relies heavily on threads and `CompletableFuture` (341 classes), and runs an integrated server with a default heap of up to 4 GB.
* **Translating Mojang's decompiled code (the Eaglercraft approach) is ruled out on legal grounds**, not only technical ones (see §6.1).
* **Recommended approach:** a clean-room **TypeScript engine running on WebGL2 and Web Workers**. It loads the **player's own Minecraft JAR at runtime, in their browser**, and is driven by Mojang's **data files**: blockstates, models, textures, sounds, worldgen JSON, recipes, loot tables and tags. Visuals and data-driven content can then be exactly original. Code-defined behaviour (physics, lighting, the noise-evaluation engine, AI, networking) must be **reimplemented**. Its fidelity has to be proven by tests against the real game, not assumed.

---

## 1. Installation inspection

### 1.1 Actual layout (differs from the brief)

The archive `Recreation of MC browser.7z.001–.003` (1.0 GB compressed, 1.53 GB unpacked, 7,518 files) contains a **raw `.minecraft`-style folder**. There is no `minecraft_source/` or `browser_port/` wrapper.

```
Recreation of MC browser/
├── assets/        870 MB  indexes/{1.12,30,32,36}.json, log_configs/, objects/
├── libraries/     404 MB  Maven-layout JARs (for several versions)
├── resourcepacks/ (empty)
└── versions/      205 MB
    ├── 26.4/                       26.4.jar, 26.4.json, natives/, TLauncherAdditional.json
    ├── 26.2/, 26.1.1/, 1.12.2/     other versions (not needed)
    ├── Fabric 26.1.2/, fabric-loader-0.19.3-26.1.2/
```

### 1.2 Completeness (26.4)

| Item | Result |
|---|---|
| `26.4.jar` (42.6 MB) | SHA-1 `4c2bf9e2…a82e` **matches** `downloads.client.sha1` |
| Asset index `36.json` | SHA-1 **matches**; **5,404 / 5,404 objects present**, sizes correct (485 MB) |
| Libraries (115 entries) | **75 present and hash-verified**; 40 missing, all of them **macOS/Linux-only natives** (`rules: os=osx/linux`) |
| Windows natives | present (LWJGL 3.4.3 extracted, JNA DLL) |
| Server JAR | not supplied (not required; the client JAR contains the integrated server) |

**Conclusion:** complete for running on Windows. Nothing is missing that the browser port needs, because the port consumes only `26.4.jar` and `assets/`.

### 1.3 Provenance note

`TLauncherAdditional.json` shows the install was made with **TLauncher**, an unofficial third-party launcher. The game files themselves are byte-identical to Mojang's. The recommended architecture (§7) requires every player to supply files from **their own licensed copy**. For your own use and testing it makes no difference which launcher downloaded them. For other players (for example classmates), each needs a legitimate copy.

### 1.4 Version metadata

| Field | Value |
|---|---|
| `id` / type | `26.4` / release, 2026-12-08 |
| Java | 25 (`java-runtime-epsilon`), class file major 69 |
| `world_version` | 5136 |
| `protocol_version` | **778** |
| Resource pack / data pack format | 104.0 / 129.0 |
| Main class | `net.minecraft.client.main.Main` |
| Default JVM | ZGC, `ErgoHeapSizeLimit=4G`, compact object headers |

---

## 2. Original architecture

### 2.1 JAR composition (35,198 entries)

| Area | Count | Notes |
|---|---|---|
| `net/minecraft/**.class` | 11,041 | world 4,268 · client 3,112 · util 1,026 · server 694 · network 648 |
| `com/mojang/**.class` | ~719 | `blaze3d`, `renderpearl`, `math`, `realmsclient` |
| `assets/minecraft/` | 11,993 | textures 4,420 · models 4,270 · items 1,687 · blockstates 1,314 · particles 117 · shaders 97 · atlases 13 |
| `data/minecraft/` | 10,850 | recipes 2,109 · advancements 1,935 · structures 1,710 · loot tables 1,502 · worldgen 1,285 · tags 962 |

Sounds (5,231 `.ogg`) and language files (144) live in the external `assets/objects` store, looked up through the asset index.

### 2.2 Registries (from the data generator, §2.10)

Mojang's own `net.minecraft.data.Main --reports` was run against the supplied JAR with JDK 25. Output, in summary:

* **1,311 blocks / 37,840 block states**, with properties and numeric state IDs (`blocks.json`)
* 97 registries: 1,686 items, 163 entity types, 2,049 sound events, 49 block-entity types, 26 menus, 128 particle types
* **Packets for protocol 778:** handshake 1, status 2+2, login 7+6, configuration 22+10, **play 145 clientbound + 69 serverbound**
* Biome parameter tables for the overworld and nether

This is important. **Block and item *definitions* (hardness, properties, behaviours) are code, not data.** The generator turns their *shape* (names, states, IDs) into authoritative JSON, which removes guesswork from the registry layer. It must be run locally against the player's JAR (it needs Java 25). Its output is the player's own derived data and is not to be committed.

### 2.3 Rendering

* **`com.mojang.renderpearl`** is a new GPU abstraction: `api/` (device, pipeline, buffers, textures, commands), `frontend/shaders`, and backends `opengl/` (64 classes), `vulkan/` (44 + checkpoints), plus `util/dx/d3d12`/`dxgi`. Shaders are compiled with **shaderc** (GLSL→SPIR-V) and reflected with **SPIRV-Cross** (LWJGL `shaderc`/`spvc`).
* `com.mojang.blaze3d` is the older layer, still used for vertex formats, the frame graph, fonts, audio and platform windowing (SDL3 through `lwjgl-sdl`, which replaced GLFW).
* **Shaders** are GLSL `#version 330` with `GL_ARB_separate_shader_objects`, std140 uniform blocks, and `#include <minecraft:…>`. Terrain vertices are fetched from a **`usamplerBuffer` (texture buffer)**, with an optional `MULTIDRAW_TERRAIN` path. Order-independent transparency appears as `oit_*.glsl`, and post-processing as `post_effect/`.
* Chunk meshing: `client/renderer/chunk/` covers `SectionCompiler`, `SectionRenderDispatcher` (off-thread compilation), `VisGraph`/`VisibilitySet` (cave culling), and `TranslucencyPointOfView` (translucent sorting).

### 2.4 World and chunks

* `LevelChunk` holds `LevelChunkSection`s (16³), each with a `PalettedContainer` (Single / Linear / HashMap / Global palettes) for block states and biomes, plus `DataLayer` nibble arrays for light.
* Server side: `ServerChunkCache`, `ChunkMap`, `DistanceManager`, ticket system, `ChunkHolder` status pipeline (`ChunkGenerationTask`, `GeneratingChunkMap`), `ThreadedLevelLightEngine`.
* Storage: Anvil `RegionFile` (`.mca`), NBT, `IOWorker`. `util/datafix` (445 classes) upgrades old worlds.

### 2.5 World generation

* `NoiseBasedChunkGenerator` → `NoiseChunk` → **density function graph** (`levelgen/densityfunction/op`, 69 classes) defined by **data**: `worldgen/density_function` (63), `noise` (67), `noise_settings` (8). Also `Aquifer`, `Beardifier`, the surface rule engine (`material_rule` 48), carvers, features (263) / placed features (300), structures (53) + template pools (306) + 1,710 NBT structure templates, and multi-noise biome source.
* Randomness: `XoroshiroRandomSource`, `LegacyRandomSource`, `PositionalRandomFactory`, `NormalNoise`/`PerlinNoise`/`BlendedNoise`/`SimplexNoise`.
* **Implication:** *what* is generated is mostly data. *How* that data is evaluated (operators, noise, RNG, step order) is code and must be reimplemented exactly, bit for bit, for seed parity.

### 2.6 Entities, physics, player

* `world/entity` (160 + subpackages), AI in `ai/behavior` (126, the Brain system) and `ai/goal` (69). Rendering goes through `client/renderer/entity` (158) with render-state extraction (`entity/state`, 106). Entity models are mostly **Java code** (`client/model`). Only a few are data (equipment layers in `assets/equipment`).
* Physics: `Entity.move` → AABB sweep against block collision shapes (`world/phys`, `VoxelShape`). Player input → `LocalPlayer`/`LivingEntity.travel`, 20 TPS fixed tick, client-side prediction.

### 2.7 Inventory and interaction

`world/inventory` (114 classes: menus/slots), `world/item` (129) + data components (`item/component` 80), `item/crafting` (78) driven by 2,109 recipe JSONs, `client/gui/screens/inventory` (77). Block breaking speed and drops come from code (hardness, tool rules) + data (tags, loot tables).

### 2.8 Audio

`client/sounds`: `SoundEngine` on OpenAL (LWJGL) with `JOrbisAudioStream` (Ogg Vorbis decoding in Java), `sounds.json` mapping events to weighted variants, and `MusicManager`.

### 2.9 Networking

Netty TCP. Even singleplayer uses an **integrated server** (`server/`) with an in-memory connection. Protocol states run handshake → status/login → configuration → play. Production servers use VarInt framing, zlib compression, AES/CFB8 encryption and Microsoft/Mojang auth (`authlib`, `msal4j`).

### 2.10 Dependencies (26.4.json, 115 entries)

| Group | Libraries | Browser relevance |
|---|---|---|
| Native / platform | LWJGL 3.4.3 (core, opengl, vulkan, sdl, openal, stb, freetype, jemalloc, shaderc, spvc, vma), JNA, oshi, jtracy, java-objc-bridge | **Unusable.** Native code. Browser equivalents: WebGL2/WebGPU, Pointer Lock, Web Audio |
| Networking | Netty 4.2.19 (+ epoll/kqueue natives) | **Unusable.** Browsers cannot open raw TCP |
| Auth / services | authlib, msal4j, azure-json, patchy, blocklist | Not needed for singleplayer. Auth needs a server-side component |
| Pure Java logic | DataFixerUpper, Brigadier, fastutil, Guava, Gson, JOML, ICU4J, commons-*, log4j, jorbis, lz4 | Would only matter if Java ran in the browser. A TS engine uses JSON/TypedArrays/native equivalents |

---

## 3. What can be reused

**Reused unmodified, loaded at runtime from the player's own JAR or asset store (never redistributed):**

| Asset | Use |
|---|---|
| Block/item textures, `.mcmeta` animations, `atlases/*.json` | Direct, via a texture atlas builder |
| `blockstates/*.json`, `models/**/*.json`, `items/*.json` | Direct. A JS port of Mojang's *model format* (not code) bakes the quads |
| `sounds.json` + 5,231 `.ogg` files | Direct. Chrome, Firefox and Edge decode Vorbis through `decodeAudioData`. Safari support varies by version and needs testing, possibly with a WASM Vorbis decoder fallback |
| `lang/*.json`, `font/*` (bitmap + unifont) | Direct |
| GUI textures (`textures/gui`) | Direct. Layouts are code (see §4) |
| `data/minecraft/**`: recipes, loot tables, tags, worldgen JSON, structure NBT, dimension types, damage types, trims | Direct, as **inputs** to reimplemented systems |
| Data generator reports (`blocks.json`, `registries.json`, `packets.json`) | Authoritative registry and protocol shapes |

**Reusable as reference only (behaviour to match, not code to copy):** the GLSL shaders' visual math (fog, lightmap, ambient occlusion conventions) informs the WebGL2 shaders.

## 4. What must be rewritten

All Java code. In particular:

* **Renderer.** WebGL2 has no texture buffers, no `ARB_separate_shader_objects`, and no geometry/compute stages. Vulkan, D3D12 and the shaderc pipeline do not apply. The shaders must be ported to GLSL ES 3.00.
* **Block/item behaviour.** Hardness, collision shapes for non-cube blocks, interaction logic, block entities (chests, furnaces) and redstone are code. Collision and outline shapes are **not** in the data files.
* **Entity models and animation.** Most mob geometry lives in Java classes and must be rebuilt per mob, entity by entity.
* **Physics and movement**, including the exact constants and tick order.
* **Lighting engine** (sky/block light propagation and its exact rules).
* **Worldgen evaluator** (density function ops, noise, aquifers, surface rules, features, structures).
* **AI, spawning, combat, hunger, survival rules.**
* **GUI layout and widgets** (screens are code; only textures are assets).
* **Networking** (protocol 778 codecs over WebSocket, see §6).
* **Persistence** (worlds in OPFS/IndexedDB; Anvil/NBT compatibility is optional).

## 5. Browser compatibility limitations

| Limitation | Effect |
|---|---|
| No raw TCP/UDP | Multiplayer with Java servers needs a WebSocket↔TCP proxy |
| CORS on Mojang/Microsoft auth endpoints | Online-mode login needs a server-side helper. Offline-mode servers come first |
| WebGL2 = GLES 3.0 feature set | No texture buffers, compute or multidraw-indirect (`WEBGL_multi_draw` only, partial). WebGPU fixes most of this, but support varies by browser and OS |
| Memory | ~4 GB per tab in practice. No 4 GB JVM-style heap. Chunks must live in compact TypedArrays |
| Threads | Web Workers with no shared object heap. `SharedArrayBuffer` requires cross-origin isolation (COOP/COEP headers) |
| Main-thread budget | GC pauses, input latency and Pointer Lock quirks. Fullscreen/keyboard-lock only partly prevents shortcuts like Ctrl+W |
| Storage | OPFS/IndexedDB quotas vary. Users may need to grant persistence |
| Audio | Autoplay policy. Web Audio needs a user gesture before starting |

## 6. Options considered

### 6.1 Run or translate the original Java

**A. A JVM in the browser (CheerpJ).** Leaning Technologies' *Browsercraft* demo runs unmodified **Minecraft 1.2.5** in the browser through CheerpJ, with LWJGL emulated over WebGL. Their published support has been Java 8/11/17, with Java 21 on the roadmap. One recent third-party article claims a CheerpJ release added Java 21/25, but I could not confirm it from Leaning Technologies' own sources. Even if Java 25 bytecode were accepted, 26.4 also needs:
- LWJGL 3.4 **SDL3 + OpenGL 3.3 core** (or Vulkan) emulated, plus FFM (`java.lang.foreign`) calls
- an integrated server, worldgen threads and a multi-GB heap, running in a JIT-to-WASM/JS JVM

I expect this to be **unplayably slow and fragile** for a 2026 version. It is still worth one bounded experiment (≤1 day, §9 Phase 0) as a reference point, run only on your own machine with your own JAR.

**B. Decompile and AOT-compile (TeaVM, the Eaglercraft approach).** This requires decompiling, modifying and **redistributing Mojang's code**, which violates the EULA. Eaglercraft was taken down by DMCA for this reason. Technically it would also take years of rework for 26.4, given its threads, FFM and reflection. **Not recommended. I will not take this path.**

### 6.2 Clean-room engine driven by original data (recommended)

Write an original TypeScript engine. Treat the player's JAR as a **runtime data source**: unzip it in the browser with the built-in `DecompressionStream('deflate-raw')`, so no zip library is needed. Visual and content fidelity comes from the original assets. Behavioural fidelity comes from careful reimplementation, **verified by differential tests** against the real game (see §8).

### 6.3 Where WebAssembly fits

Not as "Java→WASM". It is an *optional* later optimisation for hot loops: meshing, noise and lighting. That would be Rust/C compiled to WASM, only where profiling shows TypeScript Workers are the bottleneck.

---

## 7. Proposed technical architecture

```
                ┌──────────────── Main thread (client) ────────────────┐
 Player's JAR ─▶│ AssetManager ─▶ ResourceBaker (models→quads, atlas)   │
 + assets/      │ Renderer (WebGL2; WebGPU later)  Input  Audio (WebAudio)│
 (File picker,  │ GUI/HUD   ClientWorld (render-side copy)  Prediction  │
  cached OPFS)  └───────────────▲──────────────────────┬────────────────┘
                                │ protocol messages    │
                                │ (modelled on 778 play│packets)
                ┌───────────────┴──────── Worker: "integrated server" ─┐
                │ World/ChunkManager  Ticking (20 TPS)  Entities/AI    │
                │ Physics  Lighting  Inventory/Crafting  Persistence   │
                └───────▲─────────────────────────────────────────────┘
                        │ jobs
                ┌───────┴──── Worker pool ────────────────┐
                │ WorldGen (density fn, noise, features)   │
                │ Chunk meshing  Light propagation         │
                └──────────────────────────────────────────┘
       Later: NetworkTransport = WebSocket → small proxy → real Java server (TCP)
```

**Key decisions and reasons**

1. **The client/server split mirrors vanilla's integrated server.** Simulation runs in a Worker and talks to the renderer through messages shaped like the real play packets. Multiplayer later then means swapping the transport, not redesigning the engine.
2. **No Mojang files are bundled or committed.** On first run the player selects their `<version>.jar` and `assets` folder (or `.minecraft`). Hashes are checked against the version JSON and the data is cached in OPFS. This keeps the project legally distributable as *engine only* and matches the "player supplies their own copy" model.
3. **Data-driven wherever the original is data-driven.** Blockstates, models, recipes, loot, tags and worldgen JSON are parsed rather than hand-written. Registries come from the data generator reports.
4. **Compact storage.** Paletted sections in `Uint16Array`/bit-packed `Uint32Array`, light in nibble arrays, transferred between Workers as `ArrayBuffer`s. Region-style persistence goes to OPFS.
5. **WebGL2 is the baseline.** Terrain uses ordinary vertex buffers (instead of texture buffers), with one draw per section-layer or `WEBGL_multi_draw` when available. Shaders are ported to GLSL ES 3.00 to match vanilla's lighting, fog and AO output.
6. **Minimal dependencies:** TypeScript + Vite (dev/build) + Vitest (tests). No runtime frameworks.

**Module layout** (planned for `browser_port/`, matching the brief):

```
browser_port/src/
  assets/      JAR reader, asset index, OPFS cache, hash verification
  resources/   blockstate/model baking, atlas + animation, lang, fonts, sounds.json
  registry/    blocks/items/entities from generator reports + behaviour tables
  world/       sections, palettes, chunks, heightmaps, persistence
  worldgen/    RNG, noise, density functions, aquifer, surface rules, features, structures
  lighting/    sky/block light engines
  physics/     AABB, voxel shapes, Entity.move equivalent
  entity/      entity base, player, mobs, AI
  inventory/   slots, menus, crafting, item components
  render/      WebGL2 device, chunk mesher, sky/clouds/particles, entity/GUI rendering
  input/       pointer lock, keybinds
  audio/       Web Audio engine, sound events
  net/         message protocol; later protocol-778 codec + WebSocket transport
  server/      Worker entry: integrated simulation
  client/      main-thread entry
tools/         Node scripts (verify install, run/consume data generator reports, golden-data extraction)
```

## 8. Major challenges

1. **Exact worldgen parity.** Matching vanilla terrain for a given seed requires bit-exact RNG, noise and density-function evaluation, in step order. This is achievable but very large. It is validated by comparing generated chunks against chunks the real game produces for the same seed (golden tests).
2. **Code-only content.** Collision shapes, block behaviours and ~160 entity models/animations have no data files. Each has to be implemented and checked against the real game. Shapes can be extracted as *test data* from the player's own running game with a tooling step, but not shipped.
3. **Lighting correctness and performance.** Vanilla's propagation rules are subtle. Incremental relighting must run in Workers without visible seams.
4. **Rendering throughput on WebGL2.** Many sections, translucency sorting, and the absence of texture buffers and indirect draw.
5. **Memory.** A 16-chunk render distance is about 1,089 columns × 24 sections. Compact palettes and aggressive unloading are mandatory.
6. **Multiplayer.** 214 play packets, configuration phase, compression, encryption, auth and a proxy. The protocol changes every version.
7. **Test oracle.** "Faithful" has to be measured. I propose capturing reference data (chunk dumps, physics traces, screenshots) from the real client on your machine for comparison. Only test-time comparison data stays local. It is not committed if it contains Mojang content.

## 9. Phased roadmap

Each phase ends with tests and a short doc update. Nothing is labelled as vanilla-equivalent until verified.

| Phase | Scope | Done when |
|---|---|---|
| **0. Tooling** | Repo skeleton (TS/Vite/Vitest), `.gitignore` excluding all Mojang files, install verifier, JAR reader, asset index, OPFS cache. Optional ≤1-day CheerpJ experiment | Browser loads the player's JAR + assets and verifies hashes. Counts match this report |
| **1. Resources** | Registry import from generator reports. Blockstate/model baking, atlas, animations, item models, lang, font | Model viewer renders any block state/item. Screenshots match vanilla |
| **2. Static world rendering** | Paletted sections, chunk storage, WebGL2 mesher (face culling, AO, tint, layers), sky, fog, free-fly camera, chunk load/unload | Large *imported test* world renders at target FPS. Memory measured |
| **3. Movement and interaction** | Voxel shapes, collision, player physics at 20 TPS, raycast, break/place, hotbar | Physics traces match vanilla traces within tolerance |
| **4. Lighting** | Sky/block light engines in Workers, lightmap shader | Light values match vanilla dumps |
| **5. World generation** | RNG/noise → density functions → aquifers/surface → carvers → features → structures | Per-stage golden tests against vanilla chunks for fixed seeds |
| **6. Inventory and crafting** | Slots/menus, crafting table, furnace, recipe JSON, GUI screens | Recipes produce correct results. GUI pixel-compares |
| **7. Audio** | Web Audio, `sounds.json`, positional sound, music | Correct events fire for actions |
| **8. Entities and survival** | Entity framework, items, health/hunger/damage, first mobs, spawning, loot | Per-mob behaviour checklists |
| **9. Persistence** | Save/load in OPFS. Optional Anvil import/export | Round-trip tests |
| **10. Multiplayer** | Protocol-778 codec, WebSocket proxy, offline-mode servers, then auth | Connect to a vanilla 26.4 server |

Phases 0–3 give a first playable creative-style sandbox on an imported or simple-generated world. Phase 5 (vanilla terrain) is the single largest item.

## 10. Open questions for approval

1. **Approve the clean-room, player-supplied-assets architecture (§6.2/§7)?** It is the only option I can recommend as both technically feasible and distributable.
2. **Target browsers:** desktop Chromium + Firefox as baseline, with Safari best-effort?
3. **Is a small Node/Deno WebSocket proxy acceptable later** for multiplayer?
4. **May I use the real game on your machine to capture reference data** (worldgen chunks, physics traces) for tests, kept local and uncommitted?
5. **Should I run the optional CheerpJ experiment** in Phase 0, or skip it?

## Sources (external)

- Leaning Technologies, Browsercraft showcase: https://labs.leaningtech.com/showcase/browsercraft
- CheerpJ roadmap for modern Java: https://cheerpj.com/our-roadmap-for-modern-java-in-the-browser/
- CheerpJ 4.0 release notes: https://labs.leaningtech.com/blog/cheerpj-4.0
- OpenSourceForu report on CheerpJ Java 21/25 (unconfirmed): https://www.opensourceforu.com/?p=104576
- Minecraft EULA (referenced in the JAR's `META-INF/LICENSE`): https://aka.ms/MinecraftEULA
