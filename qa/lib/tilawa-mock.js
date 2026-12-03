// Stand-in for @tilawa/core/web, served by qa/suites/tilawa.mjs in place of the real engine chunk (no model,
// no download). The suite drives it through window.__tw: what listen() does, which events arrive, and what
// it was asked for.
export async function createTilawa(o) {
  const M = (window.__tw ??= {});
  M.calls ??= [];
  M.loads = (M.loads ?? 0) + 1;
  o.onProgress?.({ stage: 'model', loaded: 1, total: 2, fraction: 0.5, fromCache: false });
  await new Promise((r) => setTimeout(r, M.loadMs ?? 30));
  if (o.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  if (M.loadFails) throw new Error('mock load failure');
  const make = (mode, passage, policy) => {
    const subs = new Set();
    const emitted = [];
    const s = {
      mode,
      passage: passage ?? null,
      subscribe: (f) => (subs.add(f), () => subs.delete(f)),
      emit(e) {
        if (e.type === 'checker') emitted.push(e);
        subs.forEach((f) => f(e));
      },
      // same rule as the real engine: filter an append-only list by event state
      mistakes: () => emitted.filter((e) => e.state === 'confirmed'),
      dispose: () => (M.disposed = (M.disposed ?? 0) + 1),
    };
    M.session = s;
    M.calls.push({ mode, passage: passage ?? null, policy: policy ?? null });
    return s;
  };
  return {
    model: { backend: 'wasm' },
    startFreeRecitation: (policy) => make('free', null, policy),
    startMemorization: (p, policy) => make('memorization', p, policy),
    async listen(session, opts) {
      if (M.listenMode === 'hang') return new Promise(() => {});
      if (M.listenMode === 'denied') {
        opts.prepared?.release();
        throw Object.assign(new Error('denied'), { reason: 'denied' });
      }
      if (M.listenMode === 'busy' || M.listenMode === 'broken') {
        opts.prepared?.release();
        const cause = Object.assign(new Error('mock cause'), { name: M.listenMode === 'busy' ? 'NotReadableError' : 'InvalidStateError' });
        throw Object.assign(new Error('mic'), { reason: 'unavailable', cause });
      }
      // the real startMicrophone's own first steps: its tap, from a blob: URL, on the prepared context
      try {
        const url = URL.createObjectURL(new Blob([window.__tapSource], { type: 'application/javascript' }));
        await opts.prepared.context.audioWorklet.addModule(url);
        new AudioWorkletNode(opts.prepared.context, 'tilawa-tap');
      } catch (cause) {
        opts.prepared?.release();
        throw Object.assign(new Error(cause.message), { reason: 'unavailable', cause });
      }
      M.opts = opts;
      return {
        stop: async () => {
          M.stops = (M.stops ?? 0) + 1;
          await new Promise((r) => setTimeout(r, 20));
          for (const e of M.final ?? []) session.emit(e);
          return M.final ?? [];
        },
      };
    },
  };
}
