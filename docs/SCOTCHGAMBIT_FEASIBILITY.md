# ScotchGambit: Running the Supplied Minecraft Java Edition Installation in a Browser

**Feasibility report. No game code has been written.**
Date: 2026-12-10. Supersedes the recommendations (not the file analysis) in `FEASIBILITY_REPORT.md` and `REVISED_PLAN.md`.

Every statement is marked by how it was established:

* **[Verified]**: checked directly on the supplied files in this session (hashes, bytecode, running Mojang's tools).
* **[Sourced]**: taken from public sources found by search. The vendor pages themselves could not be opened from this
  environment, so these should be re-checked before money or time is committed.
* **[Unverified]**: my understanding or expectation, not yet tested. Each comes with the test that would settle it.

---

## 1. Short answers

| Question | Answer |
|---|---|
| Can the supplied installation be used? | **Yes, technically.** The 26.4 client is intact, unmodified and complete for Windows [Verified]. The **files themselves** cannot be hosted for others (§3). The **software stack** they define is the basis for every route below. |
| Is running it in a browser realistically possible? | **Unproven and high-risk, but not ruled out.** CheerpJ 5 (Nov 2026) is the first browser JVM to claim Java 25 support (as *preview*) [Sourced]. Nobody has shown a modern (Java 17+, LWJGL 3) Minecraft running in it. A large native-shim layer would have to be built (§4.1). Performance on school MacBooks is the biggest unknown. |
| Can original rendering and gameplay be preserved? | **Route 1** (CheerpJ) and **Route 2** (cloud streaming) run Mojang's own code, so they preserve it fully *if they work*. **Route 3** (original server plus browser client) preserves all server-side gameplay but re-implements rendering and UI. |
| What needs individual ownership? | **Every player** needs their own licensed Minecraft: Java Edition, which means a Microsoft account with a Java Edition entitlement. This holds on every route. ScotchGambit's own accounts cannot replace it (§3). |

---

## 2. Complete inventory of the supplied archive [Verified]

`Recreation of MC browser.7z.001–003`: 1,002,473,724 bytes compressed, 1.53 GB unpacked, 7,518 files.

### 2.1 Versions

| Folder | Java | Client JAR vs Mojang SHA-1 | Windows libraries | Asset index / objects |
|---|---|---|---|---|
| `26.4` | 25 | **match** (`4c2bf9e2…`) | 75/75 present | `36`: 5,404/5,404 present |
| `26.2` | 25 | match | 88/88 | `32`: 5,057/5,057 |
| `26.1.1` | 25 | match | 75/75 | `30`: 4,749/4,749 |
| `1.12.2` | 8 | match | 30/30 | `1.12`: 1,305/1,305 |
| `Fabric 26.1.2` | n/a | not a Mojang download (TLauncher-built profile, 38 MB JAR, Fabric `KnotClient`) | not checked | n/a |
| `fabric-loader-0.19.3-26.1.2` | n/a | JSON only. Inherits from `26.1.2`, **which is not in the archive** (incomplete) | n/a | n/a |

* `assets/objects`: 7,197 files (shared across versions). `assets/indexes`: 1.12, 30, 32, 36. `resourcepacks/`: empty.
* Missing for 26.4: 40 library entries, **all macOS/Linux natives** (for example `lwjgl-*-natives-macos-arm64`). The
  install is complete for Windows only. The macOS natives are irrelevant to a browser, but they matter for Route 2 if
  servers run Linux. Those would be fetched from Mojang by the server operator.
* No server JAR is included. The client JAR does contain the integrated-server code.
* `TLauncherAdditional.json` in every version folder shows the install was made with TLauncher, a third-party launcher. The Mojang
  files are byte-identical to the originals. TLauncher does not confer any licence (§3).

### 2.2 The 26.4 client, technically [Verified]

* 35,198 entries: 11,760 classes (**not obfuscated**), 11,993 `assets/minecraft` files, 10,850 `data/minecraft` files.
  Class files are major version **69 (Java 25)**. The JAR is signed (`META-INF/MOJANGCS.*`).
* Mojang's data generator ran successfully from this JAR under JDK 25. It reported 1,311 blocks, 37,840 states,
  1,686 items, 163 entity types, and protocol **778** (play: 145 clientbound + 69 serverbound packets).
* **Native dependencies actually used by the code:**

| Native | Used by | Browser replacement needed |
|---|---|---|
| LWJGL core + **SDL3** (`org.lwjgl.sdl`, 29 classes) | window, input, GL context. There is **no GLFW** | SDL3 shim → canvas, Pointer Lock, keyboard events |
| **OpenGL 3.3 core** (`GL33C`) via `renderpearl/backend/opengl` | the renderer | GL 3.3 → **WebGL2** translation (gl4es-style) |
| **shaderc** + **SPIRV-Cross** (`GlslCompiler`, `GlPipelineRecompiler`, `NativeLibrariesBootstrap`) | the **OpenGL backend also** compiles GLSL → SPIR-V → GLSL at runtime | WebAssembly builds of both. GLSL 330 output must then be converted to GLSL ES 3.00 |
| Vulkan, D3D12/DXGI | alternative backends. `java.lang.foreign` is used **only** in the D3D12 path (25 classes) | Not needed if the GL backend is forced |
| OpenAL (8 classes) | audio | OpenAL → Web Audio shim |
| FreeType, stb | fonts, images | WebAssembly builds |
| jemalloc, jtracy, JNA/oshi | allocator, profiler, system info | stubs |
| Netty native transports | optional. Pure-Java NIO and local transports exist | the JVM's socket layer (§5) |

* The terrain shader reads vertices from a **`usamplerBuffer` (texture buffer)**. WebGL2 has no texture buffers, so
  the shim must rewrite that shader path. This is not a simple translation.

---

## 3. Licensing and distribution (the three cases)

I am not a lawyer. This summarises the Minecraft EULA (linked from the JAR's `META-INF/LICENSE`), Mojang's usage
guidelines and general copyright principles. Get the final position confirmed by the school's legal adviser or by Microsoft before launch.

| Case | Position |
|---|---|
| **A. An authorised user runs their own copy locally**, including in a browser runtime on their own machine | Generally consistent with the EULA, which permits playing and modifying your own copy for your own use, provided nothing is redistributed. |
| **B. ScotchGambit hosts Mojang's files for users who each own the game** | **Not granted by the EULA.** Re-serving the JAR or assets from ScotchGambit's servers is distribution by ScotchGambit, even if every recipient owns a licence. It needs **written permission from Microsoft/Mojang**. The legitimate pattern that avoids it: each owner's browser downloads the files **directly from Mojang's official servers**, the same way the official launcher, third-party launchers and Leaning Technologies' Browsercraft demo do [Sourced]. ScotchGambit then distributes only its own code. |
| **C. Distribution to users without authorisation** | Not permitted, and renaming the project to ScotchGambit changes nothing. **No architecture in this report does this, and I won't build one that does.** |

**Consequences**

1. **Ownership must be checked against Microsoft.** A Minecraft Java Edition licence is tied to a Microsoft account.
   The only reliable check is that the player signs in with that Microsoft account (Xbox Live → Minecraft services →
   entitlement/profile check). This **reverses the earlier "no Microsoft login" decision for game access**. ScotchGambit's own
   Supabase accounts can still be the website identity, linked to the player's Microsoft account.
   [Unverified] As I understand it, Mojang requires third-party applications to apply for approval before
   using the Minecraft services API with a new Azure app registration. Check this first, because it gates Routes 1 and 3.
2. **Students need Java Edition licences.** [Unverified, confirm with Microsoft] To my knowledge, a Minecraft
   Education licence does **not** include Java Edition. On school MacBooks each student would need their own Java
   Edition account.
3. **Branding.** "ScotchGambit" is fine. Mojang's guidelines require that you don't present it as an official
   product or use Minecraft logos as your brand. The site should carry the standard notice: *"NOT AN OFFICIAL MINECRAFT PRODUCT.
   NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT."*
4. **The supplied archive's role.** It is the **development and reference copy** on your own machine (case A):
   compatibility testing, the data generator, reference captures. It is **never uploaded to ScotchGambit's hosting** (case B/C).
   That is the only reason it isn't the deployment payload; it is not being discarded.

---

## 4. Technical routes

### Route 1: The real 26.4 client in the browser via CheerpJ

**How it would work:**
1. Browser loads ScotchGambit → the player signs in (Supabase) and links Microsoft (ownership check).
2. The page downloads `26.4.jar`, the non-native libraries and the assets **from Mojang's servers** into OPFS/IndexedDB.
   This is about 42 MB for the JAR plus libraries; assets of about 485 MB can be fetched lazily, mostly sounds. Hashes are checked against Mojang's metadata.
3. The CheerpJ runtime (from Leaning Technologies' CDN) starts `net.minecraft.client.main.Main` with the GL backend forced.
4. ScotchGambit supplies **WebAssembly JNI modules** for LWJGL (core, SDL3, OpenGL→WebGL2, OpenAL→Web Audio, shaderc,
   SPIRV-Cross, FreeType, stb) and stubs for jemalloc, jtracy and oshi/JNA.

**Evidence for:**
- Browsercraft runs unmodified Minecraft 1.2.5 in CheerpJ. It fetches `client.jar` from Mojang's servers in the browser and uses
  gl4es to bridge OpenGL to WebGL [Sourced].
- CheerpJ 5.0 (2 Nov 2026) lists Java 21 as fully supported and **Java 25 as preview**, with "small issues" expected on very large apps [Sourced].

**Evidence against / risks:**

| Risk | Detail |
|---|---|
| Java 25 = preview | 26.4 is about 11,800 classes that use `invokedynamic`/`MethodHandle` heavily (5,925 classes reference it) [Verified]. Preview bugs are likely. |
| LWJGL 3 + SDL3 shim | Browsercraft targeted LWJGL 2 / OpenGL 1.x. CheerpJ's LWJGL support was described as partial [Sourced]. A 26.4-capable shim (GL 3.3 core → WebGL2, texture-buffer rewrite, shaderc/SPIRV-Cross in Wasm, SDL3 events) is **months of specialist work**, and the work would be ours. |
| Threads | [Unverified] I believe CheerpJ schedules Java threads cooperatively on one browser thread. 26.4 runs the render thread, the integrated server, worldgen, chunk meshing and I/O in parallel. On one core, singleplayer may be far too slow. |
| Memory | Vanilla defaults allow up to a 4 GB heap [Verified, JVM args]. School MacBooks often have 8 GB shared with the GPU. A browser tab realistically gets 1–3 GB. |
| CDN and CORS | [Unverified] Browsercraft shows direct download from Mojang works for `client.jar`. Whether `resources.download.minecraft.net` and `libraries.minecraft.net` send CORS headers could not be tested here (host blocked). If they don't, a pass-through proxy would be needed, and that moves toward case B. |
| CheerpJ licence | Free "community" use covers personal, non-commercial and evaluation use. Organisational/commercial use may need a paid licence, and education terms are "contact us" [Sourced]. Confirm for a school deployment. |

**Verdict:** the only route that runs Mojang's *own* client inside the browser. It is technically conceivable but
**unproven, with a large engineering cost and a serious performance risk** on school MacBooks. It has to be de-risked
with measurements before commitment (§6).

### Route 2: The real 26.4 client on cloud machines, streamed to the browser

**How it would work:** each player gets a Linux VM with a GPU, running the official client under **their own** Microsoft
account. Video and audio stream to the browser over WebRTC, and input goes back. ScotchGambit handles login, the session queue and the stream.

* **Fidelity: 100%.** It is the unmodified game, with the original rendering, UI and mechanics. It runs on any MacBook that can play video.
* **Costs:** roughly one GPU instance per concurrent player, which is significant for a class. Latency is typically 30–80 ms.
  WebRTC media is UDP; school networks often block it, so a TURN relay over TLS/443 is needed. Bandwidth is about 5–15 Mbit/s per player.
* **Licensing:** each player still needs their own Java Edition licence. Running a player's licensed copy on a server
  operated by someone else is **not clearly covered by the EULA**. Get Microsoft's confirmation before building it.

**Verdict:** the **most faithful and lowest-engineering-risk** route. The blockers are cost and licensing, not technology.

### Route 3: The original 26.4 server plus a browser client

**How it would work:** the real **26.4 dedicated server** (`server.jar`, downloaded by the operator from Mojang, which permits
running servers) runs on ScotchGambit infrastructure in **online mode**. The browser client speaks protocol 778 over a
WebSocket↔TCP bridge and renders with the **original assets**, downloaded by the owner's browser from Mojang.

* **Original and unchanged (Mojang's server code):** world generation, block behaviour, redstone, mobs and AI, crafting and inventory
  logic, loot, survival, combat, persistence.
* **Re-implemented in the browser:** rendering (WebGL2, driven by the original models, textures and shader *behaviour*), the GUI,
  client-side movement prediction, particles and audio playback. These would be *close to* original, not identical.
  Singleplayer becomes "your own private server instance".
* **Engineering:** a large but well-understood amount. Open-source browser clients of this type already exist for older
  versions, which shows the approach works.

**Verdict:** the most practical **browser-native** route for school MacBooks. It does not preserve the original renderer and UI code.

---

## 5. Multiplayer requirements (all routes)

1. **Real 26.4 dedicated servers in online mode.** Each one authenticates every player with Mojang's session service,
   which is what guarantees only owners can join. Offline mode would drop that guarantee and is not acceptable.
2. **Browser transport.** Browsers cannot open TCP sockets.
   * Route 3: WebSocket (wss, port 443) ↔ TCP bridge next to the server. A small service; you approved the relay.
   * Route 1: the JVM's own sockets have to be carried. [Unverified] CheerpJ's documented networking uses a Tailscale-based
     VPN. A WebSocket-tunnel alternative would need to be built or confirmed with Leaning Technologies.
   * Route 2: not needed. The cloud client connects to the server over normal TCP.
3. **Authentication.** Joining an online-mode server needs a Minecraft access token, obtained through Microsoft sign-in
   (see §3, consequence 1). Those endpoints are not designed to be called from third-party web pages, so a ScotchGambit
   backend helper is needed. Tokens are kept server-side, encrypted, and never logged.
4. **Private rooms.** One server process per room (about 1–2 GB RAM each, ~1 CPU core) with whitelists, managed by a ScotchGambit
   room service. Supabase stores room ownership, membership and invites.
5. **Usernames.** In online mode **the in-game name is the player's Minecraft profile name**. ScotchGambit's username can be
   shown on the website, but it cannot replace the in-game name without breaking authentication.
6. **Persistent profiles and worlds.** World saves live on the room's server volume with backups. ScotchGambit's profile data
   (rooms, stats, links) lives in Supabase.
7. **Game modes.** Use vanilla features (gamerules, datapacks, functions, which are all supported by the real server).
   A plugin layer, such as a Fabric server mod written by us, comes only if needed.

---

## 6. Loading files without manual uploads

| Method | Works on locked-down MacBooks? | Notes |
|---|---|---|
| **Download from Mojang's official servers in the browser** after the ownership check, cached in OPFS/IndexedDB | **Yes.** No install, no upload | Recommended. ScotchGambit never hosts the files. CORS behaviour needs testing (§4.1) |
| Pick an existing `.minecraft` folder (File System Access API / `<input webkitdirectory>`) | No. Students don't have installs. Also, `showDirectoryPicker` is Chromium-only | Development use only |
| ScotchGambit-hosted mirror | Technically trivial | **Case B. Needs Microsoft's written permission.** Not used |

---

## 7. Recommended architecture

Common to all routes:

```
 Browser (Chrome/Firefox/Safari on macOS)
   ScotchGambit web app ─ Supabase Auth (site account) ─ "Link Microsoft account" (ownership)
        │                                   │
        │ game client: Route 1 (CheerpJ + Wasm LWJGL shim) │ Route 2 (WebRTC stream) │ Route 3 (WebGL2 protocol client)
        │                                   │
   files from Mojang CDN → OPFS cache       │
        │ wss:// 443                        │
 ScotchGambit backend
   ├─ auth helper (Microsoft → Minecraft token, server-side, encrypted)
   ├─ room service (create / invite / start / stop / backup)
   ├─ WebSocket↔TCP bridge (Route 1/3)  or  stream/TURN service (Route 2)
   └─ room servers: official 26.4 server.jar, online-mode, one per room
 Supabase: profiles, rooms, memberships, MS-link status (no Mojang files, no passwords handled by us)
```

**Decision process.** Measure first, commit second. Do not commit to any route before step 1 is done.

1. **Gate 0: decisions outside engineering (1–2 weeks, mostly waiting).**
   - Will each student have a Java Edition licence?
   - Will Mojang approve the Azure app for the Minecraft services API?
   - What are CheerpJ's licence terms for a school?
   - For Route 2, is it acceptable under the EULA?
   **If students won't have Java Edition licences, none of the routes can legitimately proceed.**
2. **Gate 1: CheerpJ headless experiment (the approved one day, scoped so it can produce an answer).** A full client
   cannot boot without the shim, so test what can be tested without natives, inside CheerpJ 5 in Chrome and Firefox on macOS,
   using your own copy:
   - load the 26.4 JAR and libraries (Java 25 preview compatibility);
   - run Mojang's data generator (`net.minecraft.data.Main --reports`), which is known to work on desktop JDK 25 [Verified];
   - generate terrain headlessly (create a world and generate N chunks) and time it against desktop JDK 25 on the same Mac;
   - record peak memory.

   **Pass criteria:** the reports are generated, chunk generation is within about 5× of desktop, and memory stays under 1.5 GB. **Fail → drop
   Route 1.** This needs network access in this session to `cjrtnc.leaningtech.com` and Mojang's hosts. Running it on your Mac is better
   for realistic timing.
3. **Gate 2: CORS/CDN test.** Can a browser page fetch Mojang's JAR, libraries and assets directly?
4. **Then choose:**
   * Route 1 passes and the budget allows several months of shim work → Route 1 (most faithful in-browser), with Route 3's servers for multiplayer.
   * Route 1 fails and budget is available → **Route 2** (full fidelity, streaming costs).
   * Route 1 fails and budget is limited → **Route 3** (original gameplay, re-implemented client).

Whichever route is chosen, the **server side is identical**: the official server, online mode, rooms, bridge and Supabase. That is
the part that can be built first without risk.

## 8. Phased plan (after Gate 0)

| Phase | Work | Exit test |
|---|---|---|
| 0 | Gates 0–2 above. Written results in `docs/` | Measured numbers, go/no-go per route |
| 1 | ScotchGambit site shell, Supabase Auth, profiles, required disclaimer | Auth e2e tests, RLS tests |
| 2 | Microsoft-link + ownership check (after Mojang API approval) | Owner passes. Non-owner is rejected |
| 3 | Room service + official 26.4 server instances (online mode), backups | A desktop Minecraft client can join a private room |
| 4 | Browser transport (bridge or stream) | Browser session reaches the room |
| 5 | Client: Route 1 shim **or** Route 2 streaming **or** Route 3 renderer | Playable sandbox on the lowest-spec school Mac: move, collide, break, place, hotbar |
| 6 | Inventory, crafting, survival, mobs: already original on the server. Client-side polish only | Behaviour matches desktop client side by side |
| 7 | Classroom pilot (IT allow-listing of domains, WebRTC/TURN if Route 2) | Pilot session report |

## 9. Limitations that cannot be engineered away

* **Licensing:** no route lets students without their own Java Edition licence play, and ScotchGambit cannot host
  Mojang's files without Microsoft's permission.
* **Microsoft sign-in** is unavoidable for proving ownership and joining online-mode servers.
* **In-game names** are Minecraft profile names.
* **No route has yet been shown to run Minecraft 26.4 in a browser at playable speed on a school MacBook.** Route 2 avoids this by not running the game in the browser at all.
* School network filtering and MDM settings (hardware acceleration, WebRTC) can block any route. IT must allow-list the service.

## Sources

- [CheerpJ 5.0: Java 21/25 in the browser](https://labs.leaningtech.com/blog/cheerpj-5.0)
- [CheerpJ technical data sheet](https://cheerpj.com/data-sheets/)
- [CheerpJ licensing](https://cheerpj.com/licensing/)
- [Browsercraft showcase](https://labs.leaningtech.com/showcase/browsercraft)
- [Browsercraft source](https://github.com/leaningtech/browsercraft)
- [CheerpJ 3.0 announcement](https://labs.leaningtech.com/blog/cheerpj-3.0)
- [LWJGL on CheerpJ: forum answer](https://answeroverflow.com/m/1238580335961182359)
- [Minecraft EULA](https://aka.ms/MinecraftEULA)
