// The microphone tap of @tilawa/core/web (github.com/yazinsai/tilawa, MIT), as a file of our own.
// The engine loads this code from a blob: URL, which the site's Content-Security-Policy refuses (rightly:
// scripts come from this site only), so on the live site the microphone never started. mic.ts swaps this
// copy in. qa/suites/tilawa.mjs fails if the engine's version ever differs from this one.
registerProcessor("tilawa-tap", class extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
});
