// Runs the phone-detection model off the main thread, so the game never stutters while it thinks.
// (Classic worker on purpose: the MediaPipe loader needs importScripts.)
let det = null, emb = null, lib = null, fileset = null;
async function init({ mp, model }) {
  lib = await import(`${mp}/vision_bundle.mjs`);
  const { ObjectDetector, FilesetResolver } = lib;
  fileset = await FilesetResolver.forVisionTasks(`${mp}/wasm`);
  const make = (delegate) => ObjectDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model, delegate }, runningMode: 'IMAGE',
    scoreThreshold: 0.2, maxResults: 5, categoryAllowlist: ['cell phone'],
  });
  // CPU first: it is about as fast here, and it leaves the graphics chip free to draw the game smoothly
  try { det = await make('CPU'); } catch { det = await make('GPU'); }
}
self.onmessage = async ({ data }) => {
  if (data.t === 'init') {
    try { await init(data); postMessage({ t: 'ready' }); } catch (e) { postMessage({ t: 'fail', msg: String(e) }); }
    return;
  }
  if (data.t === 'initSig') {        // fingerprint model, only needed with 3+ players
    try {
      emb = await lib.ImageEmbedder.createFromOptions(fileset, { baseOptions: { modelAssetPath: data.model, delegate: 'CPU' }, runningMode: 'IMAGE', l2Normalize: true });
      postMessage({ t: 'sigReady' });
    } catch (e) { postMessage({ t: 'sigFail', msg: String(e) }); }
    return;
  }
  if (data.t === 'sig') {
    let shape = null;
    try { shape = Float32Array.from(emb.embed(data.bmp).embeddings[0].floatEmbedding); } catch (e) { console.warn('sig', e); }
    data.bmp.close?.();
    postMessage({ t: 'sig', id: data.id, shape });
    return;
  }
  try {
    const r = det.detect(data.bmp);
    postMessage({ t: 'res', id: data.id, boxes: (r.detections || []).map(d => ({
      score: d.categories[0].score, x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height })) });
  } catch (e) { postMessage({ t: 'err', id: data.id, msg: String(e) }); }
  finally { data.bmp.close?.(); }
};
