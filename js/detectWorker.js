// Runs the phone-detection model off the main thread, so the game never stutters while it thinks.
// (Classic worker on purpose: the MediaPipe loader needs importScripts.)
let det = null;
async function init({ mp, model }) {
  const { ObjectDetector, FilesetResolver } = await import(`${mp}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${mp}/wasm`);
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
  try {
    const r = det.detect(data.bmp);
    postMessage({ t: 'res', id: data.id, boxes: (r.detections || []).map(d => ({
      score: d.categories[0].score, x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height })) });
  } catch (e) { postMessage({ t: 'err', id: data.id, msg: String(e) }); }
  finally { data.bmp.close?.(); }
};
