# ScotchGambit: Feasibility of a Browser-Native Minecraft Java 26.4

**Date:** 2026-12-10
**Scope:** an assessment only. Nothing is implemented. The earlier evidence (`docs/SCOTCHGAMBIT_*.md`, `tools/cheerpj-gate1/`) is unchanged and is cited below.
**No proprietary Minecraft files are in this repository.** All figures about 26.4 come from inspecting your local copy, which was read-only and never committed.

Labels used throughout:
* **[VERIFIED]**: measured or counted in this project.
* **[SOURCE]**: from a public source (listed at the end).
* **[ESTIMATE]**: a judgement, with its reasoning given.

---

## 1. Verdict

**A browser-native port of the *original* Minecraft Java 26.4, playable on school MacBooks and lawfully hosted by ScotchGambit, is not practical.** The cause is not one technical problem. Three independent walls each block it on their own:

1. **Licensing (decisive).** Any approach that turns Mojang's code into something ScotchGambit hosts produces a derivative of Mojang's copyrighted code and distributes it:
   - compiling it to WebAssembly;
   - translating it to JavaScript;
   - patching it.

   That is exactly what Mojang has taken down repeatedly with DMCA notices against Eaglercraft (a TeaVM-compiled Minecraft 1.5/1.8) [SOURCE]. Original code can only reach the browser if **each student's own browser fetches it under that student's own licence**, and the translation then runs on the student's device.

2. **Performance.** The only tool that can run the unmodified code in the student's browser is a JVM-in-the-browser. With CheerpJ we measured Minecraft code at **24–50× slower than desktop, on a single thread** [VERIFIED, Gate 1]. That rules out a playable game on a MacBook.

3. **Native layer.** 26.4 depends on native libraries with no browser equivalent:
   - OpenGL 3.3 core with texture buffers;
   - SDL3, OpenAL, FreeType and STB;
   - runtime shader compilation through shaderc and SPIRV-Cross;
   - JNA, plus OSHI, which uses `java.lang.foreign`.

   Replacing them is an estimated 6–12 engineer-months [ESTIMATE, Gate 1] and still leaves wall 2.

**What *is* achievable** (§6) is a hybrid:
* An **unmodified official 26.4 server** hosted on a cloud VM (not your computer). It provides 100% of the original gameplay, world generation and mechanics.
* A **browser-native client** written in HTML, CSS, JavaScript and WebGL2. It reuses open-source Minecraft-protocol projects and renders with the **student's own** game assets.

Be clear about one consequence: in this design the *client* (rendering, menus, input, client-side prediction) is independently written, so it is not Mojang's client code. Everything that decides gameplay is the original.

**A fully browser-side faithful re-implementation** (world generation, mobs, redstone and so on, all in JavaScript or WebAssembly) would be technically possible. It would be a multi-year, multi-person project that would still drift from vanilla in edge cases (§5, route D). Every comparable project has taken a decade without reaching parity.

---

## 2. Minecraft Java 26.4 architecture (as found in your copy)

| Fact | Value | Status |
|---|---|---|
| Client JAR | 42.6 MB, **11,760 classes**, unobfuscated, Java 25 bytecode | [VERIFIED] |
| Largest packages | `world/level` 2,237 · `world/entity` 1,169 · `client/renderer` 1,045 · `client/gui` 865 · `world/item` 458 · `util/datafix` 453 · `network/protocol` 375 | [VERIFIED] |
| Libraries on the classpath | 54 JARs: LWJGL 3.4.3 (core, opengl, sdl, openal, stb, freetype, shaderc, spvc, vulkan, vma, jemalloc); Netty 4.2 (used by 404 Minecraft classes); DataFixerUpper; Brigadier; authlib; msal4j; fastutil; Guava; Gson; JOML; ICU4J; log4j/slf4j; JNA; OSHI (FFM build); jtracy; text2speech; jorbis; lz4; commons-* | [VERIFIED] |
| Assets | 5,404 objects, about 870 MB | [VERIFIED] |
| Renderer | `com.mojang.renderpearl` with OpenGL 3.3 / Vulkan / D3D12 backends; GLSL compiled at runtime via shaderc → SPIR-V → SPIRV-Cross | [VERIFIED] |
| Windowing and input | SDL3 (no GLFW) | [VERIFIED] |
| Single-player | An **integrated server** running in its own thread. The client talks to it over a Netty in-memory channel using the full network protocol | [VERIFIED, by structure] |
| Threading | Separate server thread, worker pools for chunk generation and meshing, an IO pool, a render thread | [VERIFIED, by structure; 25 classes create executors or threads] |
| Data-driven content | World generation (noise router, density functions, biomes, features, structures), loot tables, recipes, tags, advancements, block and item models, blockstates: JSON inside the JAR | [VERIFIED] |
| Hard-coded content | Block behaviour (1,311 blocks), entity AI and physics (1,169 entity classes), redstone, fluids, lighting, **entity models** (geometry defined in Java code, not in asset files), GUIs | [VERIFIED, by structure] |

---

## 3. What can be compiled to WebAssembly, and what needs replacing

| Component | Compile to Wasm/JS as-is? | Why |
|---|---|---|
| Pure game logic (world, entities, items, commands, DataFixerUpper, Brigadier, codecs) | **Technically yes** with an ahead-of-time compiler (TeaVM, GraalVM Web Image). This is not straightforward. | Closed-world compilation must resolve reflection, `MethodHandle`, `invokedynamic`/`LambdaMetafactory` and records (DataFixerUpper and codecs use these heavily). TeaVM 0.13 adds Java 25 support and green threads on the WasmGC backend [SOURCE]. Web Image is "experimental" [SOURCE]. Nobody has published an AOT build of a modern (1.17+) Minecraft. **Licensing: the output is a hosted derivative of Mojang code.** |
| Integrated-server threading | **No direct equivalent** | Browsers offer Web Workers, which share no Java heap. WasmGC objects cannot be shared between threads [SOURCE]. TeaVM threads are green threads on **one** core [SOURCE]. Server tick, world generation and rendering would all share one core. |
| Netty | Replace | Needs sockets/NIO. The in-memory channel can be emulated; remote connections need WebSocket. |
| LWJGL OpenGL | Replace with WebGL2 translation | 138 GL entry points are used. `glTexBuffer`/`usamplerBuffer` in the terrain shader, indirect draws and persistent mapping have no WebGL2 equivalent (Gate 1 §4). |
| shaderc + SPIRV-Cross | Replace with Wasm builds (glslang/naga) targeting GLSL ES 3.00 | Packages exist but are not drop-in [SOURCE, Gate 1]. |
| SDL3 (window, keyboard, mouse, gamepad) | Replace with DOM events and Pointer Lock | Straightforward, but SDL is called through raw function pointers. |
| OpenAL + jorbis | Replace with Web Audio (jorbis can compile; OpenAL cannot) | Medium effort. |
| STB, FreeType, jemalloc, lz4 natives | Wasm builds (C code) or browser APIs | Medium effort. |
| JNA, OSHI (FFM), jtracy, text2speech, msal4j | Remove or stub | OS introspection, profiler and narrator have no browser role. Microsoft login must use the browser MSAL flow. |
| File IO (saves, options, resource packs) | Replace with OPFS or IndexedDB, plus server-side backup | Medium effort. |
| Memory | Constrained | 26.4 expects 2–4 GB of heap. Wasm32 is capped at 4 GB. **Safari does not ship Wasm Memory64** [SOURCE]. CheerpJ capped the heap at 2 GB [VERIFIED]. |

---

## 4. Licensing requirements (applies to every route)

1. **ScotchGambit accounts are not Minecraft licences.** A unique ScotchGambit username and password is fine for the *website*. Playing Minecraft Java Edition still requires **each student to own Java Edition**, through a Microsoft account. Offline-mode servers or skipping the ownership check would bypass Microsoft authentication, and are excluded.
2. **Ownership must be proven through Microsoft.**
   - The browser uses Microsoft's OAuth (MSAL.js), then Xbox Live, then Minecraft services.
   - New Azure applications need Mojang's approval before they may call the Minecraft services API [SOURCE: Mojang's policy for third-party launchers; **confirm current terms**].
   - This is a separate login from ScotchGambit's own account. The student links the two once, and ScotchGambit never stores Microsoft passwords.
3. **No Mojang code or assets on ScotchGambit's hosts** (Netlify, Supabase or relay). The student's browser downloads textures, sounds, models and language files from Mojang's own servers, or from the student's local copy, into browser storage (Cache/OPFS).
   - Whether Mojang's download servers send the CORS headers a browser needs is **untested** (the Gate 2 item).
   - If they do not, the student's browser would need a pass-through proxy. That is a grey area, so get legal advice.
4. **Official server software** may be run by anyone to host a game. This is normal practice, and the server JAR comes from Mojang. A school-run service should still review the Minecraft EULA and Commercial Usage Guidelines, especially for any fees, and be designed in online mode.
5. **Student data.** Pupils are minors, so GDPR / UK-GDPR (child data), school consent and data minimisation apply to the account system.
6. **Licensed alternative to note.** *Minecraft Education* is Microsoft's licensed product for schools and runs on macOS. It is Bedrock-based, not Java 26.4. It is out of scope, but it is the lowest-risk option if the school's priority is legality over Java fidelity.

---

## 5. Routes compared

| Route | What runs in the browser | Original gameplay/worldgen/mechanics? | Lawful hosting? | Playable on school MacBook? | Effort [ESTIMATE] |
|---|---|---|---|---|---|
| **A. JVM in the browser (CheerpJ) on the student's own JAR** | Original bytecode, unmodified | Yes | Yes, if the JAR is fetched by the student and CheerpJ is licensed commercially | **No**: 24–50× slower on one thread [VERIFIED] | Native layer 6–12 person-months; still too slow |
| **B. AOT-compile 26.4 to Wasm (TeaVM/GraalVM), "Eaglercraft-style"** | Compiled Mojang code | Yes, if compilation succeeds | **No if ScotchGambit hosts the output** (Eaglercraft precedent) [SOURCE]. Compiling *in the student's browser* needs a whole-program Java→Wasm compiler running in a tab (GBs of RAM, minutes to hours). That is research, not product work. | Possibly 20–40 FPS at low render distance, judging by the Eaglercraft 1.8 precedent, but 26.4 is far heavier and single-threaded | 2–4 person-years of research, high risk, plus redoing it for every Minecraft update |
| **C. Hand/tool translation of the Java source to TypeScript** | Translated Mojang code | Approximately | **No**: a derived work | Possibly | Several person-years; never in sync with updates |
| **D. Faithful clean-room re-implementation, fully in browser** (TypeScript + Rust/C→Wasm), reading Mojang's data/assets from the student's copy at runtime | Our code; Mojang's data | **Partly.** Data-driven parts (terrain noise, biomes, loot, recipes, models) can match exactly. Hard-coded logic (mob AI, redstone, block behaviour, lighting, structures) is re-written and will diverge. | Yes (no Mojang code) | Yes, with reduced render distance | **5–10+ person-years** to approach vanilla. Precedents: Cuberite (C++) and Glowstone (Java), each about 10+ years, never reached vanilla parity. Mojang's own C++ Bedrock rewrite still differs from Java. |
| **E. Hybrid: browser-native client + official 26.4 server in the cloud** *(recommended)* | Our client (WebGL2 renderer, UI, input, prediction), student's assets | **Yes, fully on the server side.** World generation, mobs, redstone, crafting, survival and saves are Mojang's code. The client's look and feel is our re-implementation. | Yes: client is our code, server is Mojang's unmodified official server, assets come from the student | Yes. The client does only rendering and input. Existing browser clients already do this [SOURCE]. | MVP 3–6 person-months; polished 9–18 person-months (§8) |

**Is E "streaming"?** No. No video is sent. The browser receives the normal Minecraft protocol (chunks, entities) and renders it itself, exactly as the desktop client does when joining a server.
**Is E "Minecraft on my personal computer"?** No. The official server runs on a cloud VM or container.
**Honest caveat:** single-player in E is a private server instance per world in the cloud, not code running inside the tab. A *fully offline* single-player that runs inside the browser is only possible through routes A–D, and those fail on the grounds above.

---

## 6. Proposed architecture (route E)

```
 Student's browser (Chrome / Firefox / Safari, school MacBook)
 ├── ScotchGambit site (Netlify, static HTML/CSS/JS)
 │     login/register (Supabase Auth), world list, settings
 ├── Microsoft sign-in (MSAL.js) → Minecraft ownership + profile token   (student's own licence)
 ├── Asset loader → Mojang asset servers (or the student's local copy) → OPFS cache
 │     (textures, models, blockstates, sounds, lang; never stored by ScotchGambit)
 └── Game client (TypeScript + Web Workers + WebGL2)
       protocol 778 codec · chunk decoder · mesher (Workers) · renderer · GUI · input · audio
       client-side prediction (movement physics, block interaction)
              │  WSS (port 443)
              ▼
 Relay / session gateway (small Node/Go service, NOT on Netlify)
   WebSocket ↔ TCP bridge · checks Supabase JWT · routes student to their world
              │  TCP 25565 (private network)
              ▼
 World hosts (cloud containers): official, unmodified 26.4 dedicated server, online-mode
   one container per active world, started on demand, stopped when idle
   world files → object storage snapshots (per account)
 Supabase: accounts (username + password), profiles, world ownership, room membership, quotas
```

**Account requirements, mapped:**
1. **Unique username and password.** Supabase Auth requires an email identifier internally. Use a synthetic address such as `username@students.scotchgambit.invalid`, or Supabase's custom-auth hook, and enforce unique usernames with a database constraint.
2. **Login to own account.** Supabase JWT, with row-level security on every table.
3. **Own progress and worlds.** Each world belongs to an account. Its files live with the world host and in object storage, and only the owner's JWT can start or join it. Player progress (inventory, advancements) is stored *by the official server* in the world's `playerdata`, keyed by Minecraft UUID.
4. **Chrome/Firefox/Safari.** WebGL2, Web Workers, WebSocket, Pointer Lock and OPFS are available in all three. Avoid relying on WebGPU and Memory64.
5. **Multiplayer.** It is built in: several students join the same world host. Private rooms use the server's allow-list, managed from Supabase.
6. **Netlify plus a backend.** Netlify serves the static site only. Supabase handles auth and data. A container platform (Fly.io, Hetzner, Railway, etc.) runs the relay and world servers, because Netlify cannot host long-lived WebSocket or TCP processes.

---

## 7. Reuse versus rewrite (route E)

| Piece | Reuse | Rewrite/new |
|---|---|---|
| Game rules, world generation, mobs, redstone, saves | **Official 26.4 server, 100% reused, unmodified** | — |
| Protocol (packets, NBT, chunk format, data components) | `minecraft-protocol` / `mineflayer` (PrismarineJS, MIT): supports up to 26.1.2 / protocol 775 [Gate 1 research] | Add protocol 778 (26.4) definitions; keep up with each Minecraft release |
| Block/item/registry data | `minecraft-data` (PrismarineJS); otherwise generate from the student's copy | Extend to 26.4 |
| Rendering of blocks from vanilla models/textures | `prismarine-viewer`; `minecraft-web-client` (zardoy, MIT; supports servers 1.8–1.21.5, now "maintenance only") [SOURCE] | Port to 26.4 block/model formats; performance work for MacBooks |
| Entity models | Partial (prismarine-viewer has some) | **Many must be rebuilt by hand**: 26.4 defines entity geometry in Java code |
| GUI (inventory, crafting, furnace, chests, villagers, settings, chat) | Partial, from minecraft-web-client | Extensive. Has to look like vanilla and follow 26.4 behaviour |
| Client-side prediction (walking, swimming, collisions, block placing rules) | `prismarine-physics` (lags behind latest versions) | Update to 26.4 movement rules |
| Particles, sky, weather, lighting, fog, animations, sounds | Little | Substantial |
| Version bridging (prototype only) | **ViaProxy** (open-source protocol translator), to let an existing 1.21.x browser client join a 26.4 server **[UNTESTED]** | — |
| Website, accounts, world management | Supabase SDK; plain HTML/CSS/JS | Small–medium |
| Relay, server orchestration | Existing WebSocket↔TCP proxies (bundled with minecraft-web-client) | Session broker, idle shutdown, backups |
| World generation in browser (route D only) | `deepslate` (misode, TypeScript: noise router, density functions, chunk generator) [SOURCE]; `cubiomes` (C, biome layouts) | Features, structures, carvers, decoration, plus everything else |

**What must be independently written, whatever the route:** a renderer, a GUI and an input layer that imitate vanilla, a 26.4 protocol implementation, asset ingestion from the student's own copy, and the service layer. Route E stops there. Route D additionally requires re-implementing the whole game simulation.

---

## 8. Development time (route E)

These figures are [ESTIMATE]s for one experienced full-stack/graphics developer. Two developers would shorten the calendar time by about 40%.

| Milestone | Work | Time |
|---|---|---|
| 0. Spikes (cheapest validation) | Official 26.4 server on a cloud VM; minecraft-web-client (1.21.x) → its proxy → ViaProxy → 26.4 server; test from a school MacBook on the school network (WSS on 443) | **1–2 weeks** |
| 1. Accounts and world service | Supabase username/password, world ownership, on-demand server containers, backups, Netlify site | 4–6 weeks |
| 2. Native 26.4 protocol | Protocol 778 in the forked client (drop ViaProxy); 26.x blocks, items and data components | 6–10 weeks |
| 3. Playable survival MVP | Movement, breaking, placing, inventory, crafting table, chests, mobs visible, chat, day/night | 8–12 weeks |
| 4. Vanilla look and feel | All main GUIs, entity models, particles, sounds, lighting/fog, settings, performance on MacBooks | 4–8 months |
| 5. Ongoing | Each new Minecraft release requires protocol, data and GUI updates | about 2–6 weeks per release |

**Total:** MVP **about 4–7 months**; "feels like vanilla" **about 9–18 months**.

**Other routes:**
* D: 5–10+ person-years.
* B: 2–4 person-years of research, and not lawfully hostable.
* A: blocked on performance, which no amount of development time fixes.

---

## 9. Cheapest possible route

1. **Spike, no new client code:** an official 26.4 server on the cheapest cloud VM (2–4 GB RAM, about €5–15/month [ESTIMATE]) in online mode, plus the existing **minecraft-web-client** with its proxy, plus **ViaProxy** to bridge 1.21.x↔26.4.
   - This proves browser play against real 26.4 gameplay on the school network in **days**.
   - Limitation: blocks and items added after 1.21.x are shown as substitutes. This is a prototype, not the product.
2. Then fork the client for native 26.4 support (milestone 2) and add the Supabase and world services.
3. **Costs [ESTIMATE]:**
   - Netlify and Supabase free or low tiers at first.
   - World hosts are the main cost: roughly €0.02–0.05 per active world-hour on demand, or €5–30 per month per always-on server.

---

## 10. Performance limits on school-managed MacBooks

* **Route E client:** WebGL2 is well supported. Expect smooth play at **render distance 6–10 chunks** on Apple-silicon MacBooks, and lower on older Intel MacBook Airs [ESTIMATE, from existing browser clients]. Chunk meshing must run in Web Workers.
* **Managed-device policies:**
  - IT may disable hardware acceleration, which falls back to a software GPU and makes play unusable.
  - IT may block WebSockets to unknown domains, or non-443 ports. Use WSS on 443 under the ScotchGambit domain and agree an allow-list with IT.
* **Memory:** browser tabs that exceed about 2–4 GB are killed, and Safari is stricter. Route E's client needs about 0.5–1.5 GB [ESTIMATE]. Routes A–D need 2–4 GB+, which is a risk on 8 GB machines.
* **Thermal:** fanless MacBook Airs throttle under sustained load. A server-authoritative design keeps the browser's load to rendering only.
* **Routes A/B/D (simulation in the tab):**
  - one effective core for Java-semantics code [VERIFIED for CheerpJ; SOURCE for TeaVM];
  - integrated server, world generation and rendering compete for it;
  - expect low tick rates and long world creation. Route A's measurements: 100 s just for bootstrap, a 24–50× slowdown.

---

## 11. Biggest technical blockers

1. **Licensing of Mojang code in the browser.** It cannot be compiled, translated or hosted by ScotchGambit (routes B and C). This is the hardest blocker because it is legal, not technical.
2. **Single-threaded, slow execution of the original bytecode in the browser** (route A, measured).
3. **The native layer:** OpenGL 3.3 core → WebGL2 (texture buffers, indirect draws, runtime SPIR-V shader pipeline), SDL3, OpenAL and JNA/FFM.
4. **Memory:** 26.4 needs 2–4 GB, against Wasm32 and Safari limits with no Memory64.
5. **Fidelity of any re-implemented code.** The entire simulation in route D; the client (rendering, GUI, prediction, entity models) in route E. Parity must be *tested* against the official game, not assumed.
6. **Per-student ownership checks through Microsoft authentication.** Requires Azure app approval for the Minecraft services API, and every student needs a Java Edition licence.
7. **Download access to Mojang assets from a browser** (CORS, untested), and the school network or IT policy (WebSockets, GPU acceleration).
8. **Tracking Minecraft updates:** the protocol and data change with every release.

---

## 12. Recommendation

* **Do not pursue** routes B or C (licensing), or A as a product (performance). Keep the Gate 1 harness to re-test CheerpJ releases.
* **Do not start** route D unless the goal changes to a long-term open-source re-implementation project with a team. It cannot be delivered as a school website in a reasonable time.
* **Pursue route E**, starting with the 1–2-week spike in §9, after two checks:
  1. Microsoft/Mojang's terms for the Minecraft services API and for running servers for students. Get written confirmation.
  2. That each participating student has (or the school provides) a Java Edition licence.
  If either fails, the honest options are Minecraft Education (licensed, but Bedrock-based) or an openly original game, which you have ruled out.

---

## Sources

* Eaglercraft DMCA takedowns: [TorrentFreak, "Mojang Targets Repositories of Browser-Based Minecraft Copy 'Eaglercraft'"](https://torrentfreak.com/mojang-targets-repositories-of-browser-based-minecraft-copy-eaglercraft-230224/), [TorrentFreak, "Mojang Continues Crackdown on Minecraft 'Pirates'"](https://torrentfreak.com/mojang-continues-crackdown-on-minecraft-pirates-230224/)
* TeaVM: [Release 0.13.0 notes (Java 25, coroutines/threads in WasmGC)](https://www.teavm.org/docs/release-notes/0.13.0.html), [Runtime / green threads](https://www.teavm.org/docs/runtime.html), [WasmGC backend](https://teavm.org/docs/wasm-gc-backend.html)
* GraalVM Web Image: [Reference manual (experimental)](https://www.graalvm.org/dev/reference-manual/web-image/)
* WasmGC object sharing: [V8 blog, WasmGC porting](https://v8.dev/blog/wasm-gc-porting)
* Memory64: [caniuse: Wasm Memory64](https://caniuse.com/wf-wasm-memory64), [WebKit bug 300538](https://bugs.webkit.org/show_bug.cgi?id=300538)
* minecraft-web-client: [docs](https://www.mintlify.com/zardoy/minecraft-web-client), [browser compatibility](https://www.mintlify.com/zardoy/minecraft-web-client/browser-compatibility), [repository listing ("maintenance only")](https://relatedrepos.com/gh/zardoy/minecraft-web-client)
* deepslate (worldgen in TypeScript): [chunk generator example](https://misode.github.io/deepslate/examples/chunkgenerator/), [noise example](https://misode.github.io/deepslate/examples/noise/)
* Earlier project evidence: `docs/SCOTCHGAMBIT_NEXT_STEPS.md`, `docs/SCOTCHGAMBIT_FEASIBILITY.md`, `tools/cheerpj-gate1/evidence/`
