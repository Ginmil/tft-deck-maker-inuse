const V = '16.23.1', base = `https://ddragon.leagueoflegends.com/cdn/${V}`;
const j = async f => (await (await fetch(`${base}/data/ko_KR/${f}.json`)).json());
for (const f of ['tft-champion', 'tft-trait', 'tft-item']) {
  const d = await j(f); const vals = Object.values(d.data);
  console.log('FILE', f, 'top keys', Object.keys(d).join(','), 'count', vals.length);
  const pick = f === 'tft-champion' ? vals.filter(v => /Ahri|Lux|Olaf/.test(v.id)).slice(0, 2) : f === 'tft-trait' ? vals.slice(0, 2) : vals.filter(v => /19_Emblem|BFSword|InfinityEdge|Infinity/i.test(v.id)).slice(0, 4);
  for (const p of pick) console.log('ENTRY', f, JSON.stringify(p).slice(0, 1500));
  if (f === 'tft-item') {
    const pre = {}; for (const v of vals) { const k = v.id.replace(/[A-Z][a-z].*$/, '').slice(0, 20); pre[k] = (pre[k] || 0) + 1; }
    console.log('ITEMPREFIX', JSON.stringify(pre).slice(0, 600));
    console.log('ITEMIDS', vals.map(v => v.id).slice(0, 171).join(' '));
  }
  if (f === 'tft-trait') console.log('TRAITIDS', vals.map(v => v.id + '=' + v.name).join(' | '));
  if (f === 'tft-champion') console.log('CHAMPS', vals.map(v => `${v.id}/${v.name}/${v.tier ?? v.cost}`).join(' | '));
}
for (const u of [`${base}/img/tft-champion/`, `${base}/img/tft-trait/`, `${base}/img/tft-item/`]) { const r = await fetch(u); console.log('IMGDIR', u, r.status); }
