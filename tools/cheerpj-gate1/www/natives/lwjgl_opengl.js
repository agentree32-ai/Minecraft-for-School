// DISCOVERY STUB ONLY (not an implementation): records each native LWJGL requests, returns 0.
const seen = new Set();
const impl = {
  async Java_org_lwjgl_system_MemoryUtil_ngetPageSize() { return 4096; },
  async Java_org_lwjgl_system_MemoryUtil_ngetCacheLineSize() { return 64; },
};
export default new Proxy(impl, {
  has(t, k) { return true; },
  get(t, k) {
    if (typeof k !== 'string') return undefined;
    if (!seen.has(k)) { seen.add(k); console.log('[stub-lwjgl_opengl] requested ' + k); fetch('/ping?m=' + encodeURIComponent('NATIVE lwjgl_opengl ' + k)).catch(()=>{}); }
    return t[k] || (async () => 0);
  }
});
