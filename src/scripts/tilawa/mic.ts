// From the Tilawa web demo — https://github.com/yazinsai/tilawa (MIT licence, © yazinsai).
import type { PreparedMicrophone } from "@tilawa/core/web";
// emitted as a hashed file, never inlined: a data: URL would be refused just like the engine's blob:
import tapUrl from './tap.worklet.js?url&no-inline';

/**
 * The engine adds its microphone tap to the audio context from a blob: URL. The site's
 * Content-Security-Policy allows scripts from this site only, so that call fails and the page used to
 * report "No microphone found". The context is ours (listen() takes it over), so hand it the same code
 * from a file instead of loosening the policy.
 */
function serveTapFromSite(context: AudioContext) {
  const worklet = context.audioWorklet;
  if (!worklet) return; // no worklets here (insecure context): listen() says why
  const addModule = worklet.addModule.bind(worklet);
  worklet.addModule = (url: string | URL, options?: WorkletOptions) => addModule(String(url).startsWith('blob:') ? tapUrl : url, options);
  void fetch(tapUrl).catch(() => {}); // in the caches before the visitor ever goes offline
}

/**
 * `prepareMicrophone()` from @tilawa/core/web, available before the SDK chunk loads. Call it synchronously in the
 * Start tap: iOS Safari only runs audio created or resumed inside the gesture, and the first download can take long
 * enough to lose it. Null without a microphone API; `listen()` then reports why. Same constraints as the SDK.
 */
export function prepareMic(): PreparedMicrophone | null {
  if (typeof AudioContext === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  const context = new AudioContext();
  serveTapFromSite(context);
  void context.resume().catch(() => {});
  const stream = navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  stream.catch(() => {});
  let released = false;
  return {
    context,
    stream,
    release() {
      if (released) return;
      released = true;
      void stream.then((s) => s.getTracks().forEach((t) => t.stop()), () => {});
      void context.close().catch(() => {});
    },
  };
}
