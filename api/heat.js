// Returns the "most replayed" graph YouTube shows on a video, so the mixer can jump to the hook.
// GET /api/heat?v=VIDEO_ID  ->  { v, dur, peak, markers:[[startSec, intensity], ...] }
const ID = /^[\w-]{11}$/;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function parseMarkers(text) {
  const i = text.indexOf('"markers":[{"startMillis"');
  if (i < 0) return null;
  const re = /"startMillis":"(\d+)","durationMillis":"(\d+)","intensityScoreNormalized":([\d.eE-]+)/g;
  const seg = text.slice(i, i + 40000);
  const out = [];
  let m;
  while ((m = re.exec(seg))) out.push([+m[1] / 1000, +m[3], +m[2] / 1000]);
  return out.length ? out : null;
}

// The hook: the loudest stretch of the graph (ignoring the very start and end),
// then step back to where it first rises, so the song lands right as the hook begins.
function findPeak(mk) {
  const n = mk.length, lo = Math.floor(n * 0.06), hi = Math.ceil(n * 0.95);
  let best = -1, bi = lo;
  for (let k = lo; k < hi - 2; k++) {
    const s = mk[k][1] + mk[k + 1][1] + mk[k + 2][1];
    if (s > best) { best = s; bi = k; }
  }
  const top = Math.max(mk[bi][1], mk[bi + 1][1], mk[bi + 2][1]);
  let k = bi, steps = 0;
  while (k > lo && steps < 4 && mk[k - 1][1] >= top * 0.9) { k--; steps++; }
  return mk[k][0];
}

const handler = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  const v = String((req.query && req.query.v) || '');
  if (!ID.test(v)) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'bad id' })); }
  try {
    const r = await fetch('https://www.youtube.com/watch?v=' + v + '&hl=en', {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1; SOCS=CAI' },
    });
    const t = await r.text();
    const durM = t.match(/"lengthSeconds":"(\d+)"/);
    const mk = parseMarkers(t);
    res.setHeader('Cache-Control', 's-maxage=604800, stale-while-revalidate=86400');
    res.end(JSON.stringify({
      v, dur: durM ? +durM[1] : mk ? Math.round(mk[mk.length - 1][0] + mk[mk.length - 1][2]) : null,
      peak: mk ? findPeak(mk) : null,
      markers: mk ? mk.map(x => [Math.round(x[0] * 10) / 10, Math.round(x[1] * 1000) / 1000]) : null,
    }));
  } catch (e) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'fetch failed' }));
  }
};

module.exports = handler;
module.exports.findPeak = findPeak;
