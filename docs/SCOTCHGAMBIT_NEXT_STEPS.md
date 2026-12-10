# ScotchGambit: Gate 1 Results and Next Steps

**Question:** can the *actual* Minecraft Java Edition 26.4 run, playably, inside a browser through ScotchGambit?
**Date:** 2026-12-10 (investigation window approved until 2026-12-11 12:00 UTC)
**Test copy:** your supplied 26.4 installation. It was served only to a headless Chromium on `127.0.0.1` inside the
session container. It was never uploaded, never committed, and never modified.

Every statement is labelled:

* **[VERIFIED]**: measured in this session. The logs are in `tools/cheerpj-gate1/evidence/`.
* **[OFFICIAL]**: from CheerpJ's own documentation (cheerpj.com).
* **[ESTIMATE]**: an extrapolation from measured numbers. It is labelled with its assumptions.
* **[UNTESTED]**: not reached or not measurable here.

---

## 1. Answers to the seven questions

| # | Question | Answer | Status |
|---|---|---|---|
| 1 | Can 26.4 complete its Java bootstrap? | **Yes, with one workaround** (a log4j system property, no file changes). `Bootstrap.bootStrap`, `ClientBootstrap.bootstrap` and `Bootstrap.validate` all completed. | [VERIFIED] |
| 2 | Can its graphics context be initialised? | **No, not today.** LWJGL's native layer is missing. CheerpJ *does* load JavaScript modules in place of LWJGL's native libraries ([VERIFIED]), but about 2,000 natives would have to be implemented. | [VERIFIED] blocker |
| 3 | Can the main menu render? | Not reached. | [UNTESTED] |
| 4 | Can a single-player world load? | Not reached. | [UNTESTED] |
| 5 | Can chunks render correctly? | Not reached. | [UNTESTED] |
| 6 | Movement / breaking / placing? | Not reached. | [UNTESTED] |
| 7 | Acceptable performance on school MacBooks? | **Very unlikely under CheerpJ 5.** Minecraft code runs **24–50× slower** than desktop Java, on **one** thread (no parallelism), with a **2 GB** heap. | [VERIFIED] measurements, [ESTIMATE] conclusion |

**Bottom line:**
* CheerpJ can *execute* Minecraft 26.4's Java code correctly, which was not known before this gate.
* What stands between that and a running game is the native graphics, input and audio layer. That is a large but well-defined engineering job.
* The decisive problem is **CPU performance**: the game runs single-threaded at 24–50× slower than desktop. Even with a perfect graphics layer, a playable frame rate and tick rate are not expected.
* Details and the alternative that does deliver the real game are in §5–§6.

---

## 2. Test results

### 2.1 Runtime basics

| Test | Result | Evidence |
|---|---|---|
| CheerpJ 5.0 runtime loads in Chromium | OK. Init takes 0.5–1.6 s | `hello.log` |
| Java 25 bytecode (records, pattern matching) | OK | `hello.log` |
| `Runtime.availableProcessors()` / `maxMemory()` | **1 CPU / 2048 MB** | `hello.log` |
| CPU loop, 200 M iterations | **8,111 ms vs 162 ms on desktop JDK 25: about 50× slower** | `hello.log` |
| 4 threads doing the same work | Same total time as serial: **no parallelism**. Officially: "Java threads … take turns on one browser thread" [OFFICIAL] | `hello.log` |
| Experimental WasmGC engine (`wasmGC: true`) | **Crashes immediately** (`PAGEERROR illegal cast`), even on the probe | `hello_wasmgc.log` |
| Licence banner | "CHEERPJ COMMUNITY EDITION – FOR PERSONAL AND NON-BUSINESS USE ONLY" | `client1.log` |

### 2.2 Minecraft 26.4 Java code

| Step | CheerpJ | Desktop JDK 25 | Slowdown |
|---|---|---|---|
| `net.minecraft.client.main.Main` static init | 16.5–17.4 s | 0.36–0.44 s | about 40× |
| `SharedConstants.tryDetectVersion` | 35–43 s | 0.7–1.4 s | about 30–40× |
| `Bootstrap.bootStrap` (all registries: 1,311 blocks, 1,686 items, …) | **OK, 101–104 s** | 4.0–4.2 s | **about 24×** |
| `ClientBootstrap.bootstrap` | **OK, 5.3–6.2 s** | 0.27 s | about 20× |
| `Bootstrap.validate` | **OK, 0.4 s** | 0.03 s | n/a |
| Classes loaded for the steps above | 4,921 (CheerpJ trace) | 5,592 | n/a |

Evidence: `logprobe_cj.ping.log`, `logprobe_simple.ping.log`, `logprobe_desktop.ping.log`, `trace4.*`.

**Root cause of every earlier "crash" [VERIFIED]:**
* log4j-core 2.26 throws `java.lang.ClassCastException` (no message, 0 stack frames) on the first logging call inside CheerpJ.
  This one fault caused:
  - the failed client launch (`client1.log`, `client2.log`);
  - the failure of `NativeLibrariesBootstrap.loadLibraries` (`stages_natives.log`);
  - the apparent "silent death" of `bootStrap`. Its last step, `wrapStreams()`, routes `System.out` through log4j, so every later `println` threw (`trace4.*`).
* **Workaround [VERIFIED]:** the JVM property `log4j2.loggerContextFactory=org.apache.logging.log4j.simple.SimpleLoggerContextFactory`.
  With it, all logging and bootstrap steps pass (`logprobe_simple.ping.log`).
* Which part of log4j-core triggers the CheerpJ bug is **unconfirmed**. CheerpJ gives no stack trace for it. It is a CheerpJ runtime incompatibility worth reporting to Leaning Technologies.

**Other runtime findings [VERIFIED]:**
* `Thread.getStackTrace()`/`getState()` of *another* thread return empty and `NEW`, so watchdog-style diagnostics don't work.
* A busy Java main thread can block the browser page entirely: `page.evaluate` never returned during a run. This is why all later tests report progress through HTTP checkpoints (`/ping`).
* **Mojang data generator (`net.minecraft.data.Main --reports`):** *see §2.5.*

### 2.3 Native dependencies (exact blockers) [VERIFIED]

All runs used the log4j workaround. Evidence: `native2_loadJNA_hang.txt`, `native3.log`, `native4.log`.

| Component | What happens in CheerpJ |
|---|---|
| **JNA** (`NativeLibrariesBootstrap.loadJNA` → `com.sun.jna.Native.getLastError`) | **Hangs** (>600 s, never returns). JNA's static initialiser tries to unpack and load its `jnidispatch` native. |
| **LWJGL core** (`org.lwjgl.system.Library`) | `UnsatisfiedLinkError: Failed to locate library: lwjgl.js`. **CheerpJ maps LWJGL's `System.loadLibrary` to a JavaScript module.** With a stub `lwjgl.js` on `java.library.path`, `Library` initialises: "Loaded from java.library.path: /app/natives/lwjgl.js". |
| `MemoryUtil` | Next missing native: `Java_org_lwjgl_system_MemoryAccessJNI_malloc`. Everything else depends on it. |
| **OpenGL** (`org.lwjgl.opengl.GL`) | Looks for `lwjgl_opengl.js`, then `dlopen`s `libGLX`/`libGL`/`libEGL`/`libOSMesa` to find a GL platform. Fails with `IllegalStateException` when none loads. |
| **SDL3** (`org.lwjgl.sdl.SDL`) | Looks up `SDL3.js` through LWJGL's own `dlopen`. SDL has no JNI natives; it is called through function pointers. |
| STB / FreeType / shaderc / spvc | Same pattern: a JNI module (`lwjgl_stb.js`) or `dlopen` plus function pointers. |
| Vulkan / D3D12 | Not needed if the OpenGL backend is forced. FFM (`java.lang.foreign`) is used only in the D3D12 path. |

**Native surface a replacement must provide** [VERIFIED, counted from the LWJGL 3.4.3 JARs]:

| Area | Native methods |
|---|---|
| `org.lwjgl.system.JNI` (call-through-function-pointer trampolines; used by SDL3, OpenAL, shaderc, spvc, GL) | 1,775 |
| `MemoryAccessJNI` (malloc/free/…) | 21 |
| `DynamicLinkLoader` (`dlopen`/`dlsym`) | 4 |
| libc (`LibCString`, `LibCStdio`, `LibCStdlib`, `LibCLocale`) | 48 |
| libffi | 52 |
| `JNINativeInterface` | 50 |
| OpenGL bindings | 2,278 declared. **Minecraft's renderer calls 138 distinct GL entry points** (§4). |
| STB | 224 |

The number Minecraft *actually needs* is much smaller than these totals, but it can only be found by running further. Most of the `JNI.invoke*` signatures are generic and could be served by one dispatcher.

### 2.4 JavaScript-native bridge and WebGL2 proof of concept [VERIFIED]

`tools/cheerpj-gate1/src/poc/GLPoc.java` and `www/poc.html` deliberately do only what is needed to validate the pipeline. Evidence: `glpoc_run1.log`, `glpoc2.log`, `glpoc2.png`.

| Check | Result |
|---|---|
| `sun.misc.Unsafe` off-heap: `allocateMemory`, typed put/get, `copyMemory`, direct `ByteBuffer` | **OK** (`bprobe.log`) |
| JavaScript reads memory written by Java `Unsafe` (through `CJ3Library.getJNIDataView()`) | **OK** (`cafebabe`) |
| Java reads memory written by JavaScript | **OK** (`13579bdf`) |
| `long` parameters into JavaScript | Arrive as `BigInt` |
| `long` returned from JavaScript as `BigInt` | **Broken: always 0** (`glpoc_run1.log`) |
| `long` returned from JavaScript as `Number` | **OK and exact up to 2^53** (`glpoc2.log`). Pointers in CheerpJ memory are far below that. Genuine 64-bit GL values (sync objects, timer queries) need care. |
| Empty JavaScript-native call | **9.8–11.5 µs** per call |
| WebGL2 context, shader compile and link, vertex upload **from a raw Java pointer**, draw | **OK.** The pixel read back into Java memory is triangle colour (81,77,97,255); the corner is the clear colour (26,26,38,255). Screenshot: `glpoc2.png`. |
| One native call doing about 9 WebGL operations (one draw) | about 60 µs (2,000 draws in 119 ms, software GPU) |

**Conclusion:** Java → JavaScript native → WebGL2 works with real pointers. The *mechanism* a graphics layer would need exists. This proves the plumbing only; it is not an LWJGL implementation.

### 2.5 Mojang data generator in CheerpJ

* Desktop JDK 25: `--reports` completes ("All providers took: 2386 ms") [VERIFIED].
* CheerpJ, first run: after about 600 s, `Exception in thread "main"` with no details [VERIFIED negative result].
* CheerpJ, second run with checkpointed exception capture: after **555 s** inside `net.minecraft.data.Main.main`, it throws `java.lang.ClassCastException` with **no message and 0 stack frames**. This happened **with** the log4j workaround active, and logging itself passed in the same run (`datagen2.ping.log`) [VERIFIED negative result]. It is the same opaque CheerpJ `ClassCastException` signature as the log4j fault, so log4j is not the only code that triggers it. Without a stack trace the origin cannot be found from inside CheerpJ. **Inconclusive by time-box; not retried.** The implication: further 26.4 code paths (resource loading, world creation) may hit the same CheerpJ bug, and that must be fixed by Leaning Technologies.

---

## 3. Can the measured overhead support Minecraft?

* **Per-call bridge cost:** about 10 µs [VERIFIED]. If Minecraft's renderer makes 1,000–5,000 GL calls per frame [ESTIMATE; I could not count them here because there is no GPU and no Linux natives in your install], the bridge alone costs **10–50 ms per frame**, before any GL work.
* **Java CPU cost:** Minecraft code runs **24–50× slower** on **one** thread [VERIFIED]. Desktop Minecraft runs the integrated server, worldgen, chunk meshing and rendering in parallel.
  - *If* a light singleplayer scene costs about 5–10 ms per server tick plus 5–10 ms per client frame on desktop [ESTIMATE], CheerpJ would need about 120–500 ms for **each**.
  - That is roughly **1–5 frames per second and 2–8 ticks per second** instead of 60 FPS and 20 TPS, before graphics overhead.
* **Start-up:** bootstrap alone takes about 2.5 min [VERIFIED]. Resource loading (texture atlases, baking models for 37,840 block states) and spawn-area generation are much heavier than bootstrap [ESTIMATE: several minutes to tens of minutes].
* **Memory:** a 2 GB heap cap [VERIFIED] against vanilla's default allowance of up to 4 GB.

**Verdict:** this is a hard performance gap of about an order of magnitude, not a tuning problem. Only a much faster CheerpJ execution engine could change it, for example a stable WasmGC engine (planned for CheerpJ 6.0 [OFFICIAL]; it crashes today [VERIFIED]).

---

## 4. OpenGL → WebGL2 compatibility (the 138 GL entry points Minecraft's GL backend calls) [VERIFIED list, analysis per WebGL2 spec]

| Class | Functions (examples) | WebGL2 |
|---|---|---|
| **Direct** | buffers, VAOs, shaders/programs, uniform blocks, samplers, textures (`glTexImage2D/SubImage2D`), blend/depth/stencil state, viewport/scissor, `glBlitFramebuffer`, `glCopyBufferSubData`, `glDrawBuffers`, `glReadPixels`, `glVertexAttribDivisor`, `glDrawArraysInstanced`, `glFenceSync` | 1:1 |
| **Emulatable** | Direct State Access (`glCreate*`, `glNamed*`; Minecraft already has an *emulated* DSA path); `glMapBufferRange`/`glUnmapBuffer`/`glFlushMappedBufferRange` → shadow copy + `bufferSubData`; `glBufferStorage` → `bufferData`; `glVertexAttribFormat/Binding` → `vertexAttribPointer` at draw time; `glMultiDrawArrays`/`…BaseVertex` → `WEBGL_multi_draw` or loops; `glClearDepth`, `glDrawBuffer`; `glEnablei`/`glColorMaski` → `OES_draw_buffers_indexed`; `glClipControl` → `EXT_clip_control` (browser-dependent); debug/labels → no-ops; timer queries → `EXT_disjoint_timer_query_webgl2` or stubs | Needs a translation layer |
| **Hard** | `glTexBuffer` + `usamplerBuffer`: **the terrain vertex shader fetches vertices from a texture buffer**, which WebGL2 lacks. It needs a 2D-texture emulation **and shader rewriting**. `glDrawArraysIndirect`/`glMultiDraw*Indirect`: no indirect draws in WebGL2; they would have to be replayed on the CPU. `glPolygonMode` (debug wireframe only) | Requires modifying shaders and draw logic at runtime |
| **Shader pipeline** | Minecraft compiles GLSL 330 → SPIR-V (shaderc) → GLSL (SPIRV-Cross) at runtime, via function pointers | Needs WebAssembly builds of glslang/shaderc and SPIRV-Cross, configured to output **GLSL ES 3.00**. Packages exist (`@webgpu/glslang`; `cross-shader` is unmaintained), but nothing is ready to plug into LWJGL's API |
| **WebGPU** | Would mean translating Minecraft's **Vulkan** backend instead | More work than WebGL2. Not recommended |

**Is a translation layer realistic?** Technically yes. It is the same class of work as gl4es or ANGLE (gl4es itself targets GL 2.1, not 3.3 core). It is a substantial graphics-engineering project, and §3 shows it would not make the game playable under CheerpJ.

---

## 5. Architectures compared

| Architecture | Runs the real 26.4 code? | Playable on school MacBooks? | Licensing fit | Effort | Status |
|---|---|---|---|---|---|
| **A. CheerpJ, full real client** (this gate) | Yes, unmodified JAR | **No** [ESTIMATE from measured 24–50× single-thread slowdown] | Good: the JAR comes from the owner, nothing is hosted by us | Native layer: [ESTIMATE] **6–12 engineer-months** (LWJGL core 1–1.5 mo, GL→WebGL2 + shader translation 3–5 mo, SDL3/input 0.5–1 mo, OpenAL→Web Audio 0.5 mo, STB/FreeType/JNA 1 mo) | Java code works; native layer missing; performance blocks |
| **A′. CheerpJ client + remote official server** | Yes | Better than A (no integrated server or worldgen in the browser), but client meshing and rendering still run 24–50× slower → **still unlikely** | Good | Same as A plus networking (CheerpJ offers TCP only via Tailscale [OFFICIAL]) | Not tested |
| **B. Other Java→Wasm runtimes** (GraalVM Web Image, TeaVM) | Ahead-of-time compiled, so potentially much faster | Unknown | **Poor:** the compiled output is a derived binary of Mojang's code that ScotchGambit would host. That is distribution (case B/C) | Very high: closed-world compilation versus Minecraft's reflection, `invokedynamic` and DataFixerUpper; Web Image is "experimental" [OFFICIAL GraalVM docs]; threads unclear | Not recommended |
| **C. Hybrid: official 26.4 server + browser frontend** (Mineflayer / prismarine / minecraft-web-client family) | **Server only.** World generation, mobs, crafting and survival are 100% original. The client is a *reimplementation* | Yes. These clients are designed for browsers | Server: fine. Client uses the owner's assets | Medium. These libraries had reached 26.1.2 (protocol 775) by Apr–May 2026 [search results], so 26.4 (778) needs updates or a protocol-translating proxy (ViaProxy-type) [UNTESTED] | Not "actual Minecraft" on the client side |
| **D. Real client streamed from a cloud GPU** (e.g. Selkies/WebRTC) | **Yes, 100%**, the unmodified client | **Yes.** The MacBook only decodes video | Each student uses their own licence; whether running it on our servers is allowed needs Microsoft's confirmation | Low–medium engineering: Linux GPU container + Selkies + ScotchGambit session broker. Running cost per concurrent player | Not tested |

---

## 6. Recommendation

1. **CheerpJ (A/A′): NO-GO for a playable 26.4 client today. Keep it on a watch list.** Correctness is proven (bootstrap passes), and the native bridge mechanism works (WebGL2 proof of concept). The blocker is execution speed, not missing features: one thread, 24–50× slower. Re-test cheaply when CheerpJ ships a stable WasmGC engine (planned for CheerpJ 6.0). The harness in `tools/cheerpj-gate1` reruns in minutes.
   *Do not* start the 6–12-month native-layer build unless a faster engine first shows ≤5× slowdown on the same bootstrap benchmark.
2. **To get the actual Minecraft 26.4 playable through ScotchGambit, the realistic route is D (streaming the real client).** It is the only option that preserves the original rendering, UI and gameplay *and* runs on locked-down MacBooks.
3. **Build the server side once, for all routes:** official 26.4 dedicated server(s) in online mode, private rooms, and Supabase-backed ScotchGambit accounts. Multiplayer needs this in every architecture.
4. **Keep C as a low-cost fallback** for very weak networks, clearly labelled as a reimplemented client.

### Next concrete steps (in order)

| # | Step | Time-box | Exit criterion |
|---|---|---|---|
| 1 | **Licensing check with Microsoft** for streaming: owners' own accounts running on a school-operated cloud host | Waiting time | Written answer |
| 2 | **Streaming spike:** Linux GPU VM, official launcher-installed 26.4 (Linux natives from Mojang, downloaded by the account owner), Selkies-GStreamer, test from a school MacBook on the school network | 2–3 days | Measured latency, FPS and bitrate; works through the school filter (WebRTC/TURN on 443) |
| 3 | **ScotchGambit static launcher on Netlify** (§7): login, session request, embedded stream | 1 week | Student logs in → stream starts |
| 4 | **Session broker** (start/stop GPU containers per student, idle timeout) | 1–2 weeks | Cost per student-hour measured |
| 5 | Official 26.4 server rooms for multiplayer | 1 week | Two students in one private world |
| 6 | (Optional, cheap) Report the log4j `ClassCastException` to Leaning Technologies with the harness, and re-run Gate 1 on every CheerpJ release | 1 h per release | Slowdown factor tracked |

---

## 7. Netlify structure (preparation only, not implemented)

Netlify is a **static** host. The ScotchGambit launcher fits it. The game runtime, relay and servers **do not run on Netlify**: Netlify Functions cannot hold WebSockets, video streams or GPU sessions.

```
scotchgambit/ (Netlify site)
├── index.html            landing + "NOT AN OFFICIAL MINECRAFT PRODUCT…" notice
├── login.html            Supabase Auth (client SDK, anon key only)
├── play.html             session request → embeds stream (route D) or CheerpJ page (route A, future)
├── assets/css/, assets/js/   plain ES modules, no framework required
├── netlify.toml          build=none, headers, redirects
└── _headers              CSP; COOP/COEP only if a page needs SharedArrayBuffer (not needed for streaming)
External (not Netlify): session broker API + GPU streaming hosts (route D), official 26.4 server rooms,
Supabase (auth, profiles, rooms). Subdomains such as api., play., mc.
```

Rules:
* **No Mojang files are ever deployed to Netlify.**
* For route A, CheerpJ fetches obey CORS [OFFICIAL]. Mojang's servers would have to allow the ScotchGambit origin, and this is untested (Gate 2).

---

## 8. Unresolved issues and limits of this investigation

* **Which code inside log4j-core trips CheerpJ** (no stack frames available). The workaround is verified; the root cause is not.
* **The data generator under CheerpJ** fails with a second, unexplained empty `ClassCastException` (§2.5). It may also block resource loading and world loading.
* **JNA hang:** no workaround was tested. Likely options are JavaScript stubs for `com.sun.jna.Native`'s natives, or a JNA-free path [UNTESTED].
* **No real GPU and no macOS** in the test container. Rendering timings come from software rendering (SwiftShader). CPU slowdown factors were measured against desktop JDK 25 on the **same** container CPU, so the *ratios* carry over; absolute school-MacBook numbers do not.
* **GL calls per frame** for 26.4 could not be counted here (no Linux natives in your install, Mojang hosts blocked). It can be measured on your Mac with a GL trace tool.
* Mojang CDN CORS (Gate 2) is still untested.

## 9. Reproducing

```
tools/cheerpj-gate1/
  server.mjs      localhost static server with Range support + /ping checkpoint log
  run2.cjs        Playwright runner, writes .live/.events/.log checkpoints every 5 s
  www/run.html    generic CheerpJ launcher page (main, cp, args, javaProperties via query string)
  www/poc.html    WebGL2 pipeline proof of concept
  src/            probes: Steps, LogLoad, LogProbe, BProbe, GLPoc
  evidence/       all logs and screenshots referenced above
```

Point `www/mc` at your own installation (a symlink, never committed). Build `www/*.jar` from `src/` with JDK 25,
run `node server.mjs www 8080`, then `node run2.cjs '<query>' <seconds> out/<name>`.
