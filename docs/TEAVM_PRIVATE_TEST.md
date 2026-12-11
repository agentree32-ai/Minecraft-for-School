# ScotchGambit: TeaVM Private Test (Minecraft 26.4 compiled ahead of time to JavaScript)

**Date:** 2026-12-11. **Time box:** about 4 h of active work, reached.
**Purpose:** find out whether an ahead-of-time (AOT) Java→JavaScript/WebAssembly compiler can run Minecraft 26.4 code, and how its speed compares with CheerpJ.
**Private test only.** The compiled output (`classes.js`, 77–84 MB) contains Mojang code. It stayed in the session's scratch space and is **not** committed, hosted or shared. Your installation was read-only throughout. Only our own test code, the replacement classes, the TeaVM patches (TeaVM is Apache-2.0) and the logs are in `tools/teavm-test/`.

Labels: **[VERIFIED]** = measured here; **[ESTIMATE]** = judgement.

---

## 1. Result in one paragraph

TeaVM 0.14.1 **can compile** Minecraft 26.4's bootstrap code (it reached about 12,000 game classes plus libraries). The output **loads and runs** under V8, the same JavaScript engine Chrome uses. Getting there needed:
* a patch to TeaVM itself;
* about 25 replacement JDK classes;
* about 35 empty placeholder classes;
* about 20 added methods;
* a fix for a TeaVM library bug.

`tryDetectVersion` passes. Registry keys work. **`Bootstrap.bootStrap` runs for 1.7–2.7 s of real registration work and then fails**, so bootstrap **did not complete** within the time box. Each fix exposed the next gap, and each rebuild took 7.5–9 minutes and about 11 GB of RAM. **Status: inconclusive, leaning negative** for running the full game this way. It is clearly negative for the lawful variant, compiling inside a student's browser (§5).

---

## 2. Setup [VERIFIED]

* **TeaVM 0.14.1** (Maven Central), JavaScript target, running on JDK 25. The container had 4 vCPU and 15 GB RAM.
* **Probe** (`probe-src/TProbe.java`) runs these steps, all with the log4j SimpleLogger property set as in the CheerpJ tests:
  1. `SharedConstants.tryDetectVersion`
  2. a static-field check
  3. `Bootstrap.bootStrap`
  4. `ClientBootstrap.bootstrap`
  5. `Bootstrap.validate`
* **Runtime:** Node.js 22 (V8). The browser was not used for timing.
* **Desktop baseline** (JDK 25, same container): total 4.8–5.2 s; `bootStrap` 3.5–4.1 s (`evidence/desktop_baseline.txt`).

---

## 3. What happened, build by build [VERIFIED]

| Build | Change | Outcome |
|---|---|---|
| 1 | None | **No output.** 562 errors (108 unique) for JDK APIs missing from TeaVM's class library. See `evidence/build1_missing_apis.txt`. |
| 2 | **Patched TeaVM** so that missing members are warnings, not errors. TeaVM already replaces them with code that throws at runtime. | 77 MB `classes.js` produced. **Fails to load:** Guava's cache *extends* `ReentrantLock`, which doesn't exist in TeaVM. |
| 3 | About 25 working replacements: `locks.*`, atomic arrays, concurrent queues, `Future`, `CompletableFuture`, `ExecutorService`/`Executors`/`ForkJoinPool` (run inline on one thread), `StackWalker`, `ScopedValue`, `HexFormat`, a full 128-bit `UUID` (TeaVM's is a string-only stub) and about 10 added methods | Loads further; fails on another missing *superclass*, `java.security.Provider`. |
| 4–5 | Generated about 35 placeholder classes automatically; `KeyFactory` stand-in | **Loads and runs.** `tryDetectVersion` OK. `bootStrap` fails: "No jar file system provider found". |
| 6 | Stand-in `jar` file-system provider; embedded `version.json` and `en_us.json` | `bootStrap` fails on `HexFormat.toHexDigits(long, int)`. |
| 7 | Batch of about 12 more methods (`ConcurrentHashMap.newKeySet`, `StreamSupport.intStream`, `Locale`, `Runtime`, `Thread.threadId` …) | `bootStrap` fails with a `NullPointerException` in `MappedRegistry.register` (stack recovered by patching TeaVM's throw helper). |
| 8 | Probe prints static fields | **`Registries.GAME_EVENT` and `BLOCK` are null** under TeaVM, but correct on desktop. |
| 9 | **Fixed a TeaVM class-library bug:** `ConcurrentMap.computeIfAbsent` returned the result of `putIfAbsent`, which is `null` after a successful insert. Java requires the new value. Every `ResourceKey` went through this path. | Registry keys correct. **`bootStrap` runs about 1.77 s of registration**, then fails on `MethodHandles.lookup()` (Guava futures). |
| 10 | `MethodHandles.lookup()` added, with `findVarHandle` → `NoSuchFieldException` | `bootStrap` fails after 1.7–2.7 s: Guava wraps the exception in a `LinkageError` instead of falling back. `ClientBootstrap` fails on `ManagementFactory.getMemoryMXBean`. **Time box reached; stopped.** |

### Timings (build 10, Node.js) [VERIFIED]

| Step | TeaVM (JS) | CheerpJ 5 | Desktop JDK 25 |
|---|---|---|---|
| Module load / runtime start | 2.4–3.8 s | 0.5–1.6 s (+ class loading on demand) | — |
| `tryDetectVersion` | **OK, 69–156 ms** | OK, 35–43 s | 0.8–2.7 s |
| `Bootstrap.bootStrap` | **FAIL after 1.7–2.7 s** (incomplete) | OK, 101–104 s | 3.5–4.1 s |
| `ClientBootstrap.bootstrap` | FAIL after 0.8–1.0 s | OK, 5.3–6.2 s | 0.24–0.29 s |

**Reading the numbers carefully:**
* `tryDetectVersion` is faster than desktop here partly because the JVM loads and verifies classes on demand, while TeaVM has already compiled everything into one file. It is not a like-for-like CPU benchmark.
* `bootStrap` did not finish, so **no fair speed ratio exists**.
* What the numbers do show: TeaVM's compiled code is in a different league from CheerpJ's. It ran about 2 s of bootstrap work where CheerpJ needed about 100 s for the whole step. A rough guess is **1–3× desktop speed** for single-threaded code [ESTIMATE], but this is not proven.

---

## 4. What this shows

1. **AOT compilation of 26.4 is technically possible** in the sense that the code compiles, loads and executes correctly once library gaps are filled. That is more than was known before.
2. **The Java library gap is large and open-ended.** TeaVM's class library has none of:
   - `java.util.concurrent.locks`, executors, `CompletableFuture` or `ForkJoinPool`;
   - `MethodHandles.Lookup`, `VarHandle` or `StackWalker`;
   - a real `UUID`;
   - most of `java.security` or `java.lang.management`.

   Bootstrap alone touched dozens of these, and the game proper (resource loading, world generation, the integrated server, networking, rendering) will touch far more.
3. **TeaVM bugs exist on the path.** The `computeIfAbsent` bug silently nulled every registry key. More may exist, and each costs debugging time.
4. **Threads are not real.** The replacements run every executor task inline on one thread. That is fine for bootstrap. The real game's integrated server, chunk generation, meshing and IO pools rely on parallelism and blocking hand-offs, which inline execution changes or deadlocks [ESTIMATE].
5. **The native layer is untouched.** Graphics, windowing, sound and shader compilation are the same 6–12-month problem as with CheerpJ.

---

## 5. Can this be used lawfully? (unchanged, and now more concrete)

* **Hosting compiled output = distributing Mojang code** (the Eaglercraft precedent). Not allowed.
* **The only lawful variant is to compile on the student's device from their own copy.** That would mean running TeaVM inside a browser tab. Here, each build needed **up to about 11 GB of RAM and 7.5–9 minutes on 4 CPU cores**. A school MacBook has 8–16 GB of RAM in total, and a browser tab gets roughly 2–4 GB. **Not realistic** [VERIFIED compile cost; ESTIMATE for the browser].

---

## 6. Verdict

| Question | Answer |
|---|---|
| Can TeaVM compile 26.4 code? | **Yes**, with a patched TeaVM [VERIFIED] |
| Does the compiled bootstrap complete? | **No, not within the time box.** It runs partway; each fix exposes the next gap [VERIFIED] |
| Is it faster than CheerpJ? | **Very likely, by a large factor** [VERIFIED partial; no complete benchmark] |
| Could the full game run this way? | Only after a long, open-ended library effort, real threading and the whole native layer. That is the 2–4 person-year research estimate in `BROWSER_NATIVE_PORT_FEASIBILITY.md`, and **the result could not be hosted** [ESTIMATE] |
| Recommended next step | **Unchanged:** route E (browser client + official 26.4 server in the cloud). Keep this harness for reference. |

---

## 7. Files

* `tools/teavm-test/probe-src/`: the probe.
* `tools/teavm-test/shims/`: working single-thread replacements (concurrency, `StackWalker`, `ScopedValue`, `HexFormat`).
* `tools/teavm-test/stubs/`: link-only placeholders and the `Gen.java` generator.
* `tools/teavm-test/classlib-patches/`: added methods and fixes for TeaVM's class library, including the `UUID` rewrite and the `computeIfAbsent` fix.
* `tools/teavm-test/teavm-core-patch/`: missing members reported as warnings.
* `tools/teavm-test/resources/`: the resource supplier and `jar` provider stand-in.
* `tools/teavm-test/build.sh`, `runjs.cjs`, `pom.xml`: build and run.
* `tools/teavm-test/evidence/`: build summary, missing-API list, run logs, desktop baseline.

**Reproducing it:**
1. Set `TEAVM_TEST_DIR` to a scratch directory laid out like this tool folder.
2. Provide `mccp.txt`, the classpath of your own local installation.
3. Resolve TeaVM with `mvn dependency:copy-dependencies -DoutputDirectory=tool/lib`.
4. Compile each source folder.
5. Run `build.sh <name> js -f classes.js`.

**Never commit or host the output.**
