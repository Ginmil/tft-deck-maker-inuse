const get = async (u) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); return { ok: r.ok, status: r.status, text: r.ok ? await r.text() : '' }; } catch (e) { return { ok: false, status: e.message, text: '' }; } };
const v = await get('https://ddragon.leagueoflegends.com/api/versions.json');
console.log('versions', v.status, v.text.slice(0, 200));
const vers = v.ok ? JSON.parse(v.text).slice(0, 3) : [];
for (const ver of vers) for (const f of ['tft-champion', 'tft-trait', 'tft-item', 'tft-augments']) {
  const r = await get(`https://ddragon.leagueoflegends.com/cdn/${ver}/data/ko_KR/${f}.json`);
  const ids = r.ok ? Object.keys(JSON.parse(r.text).data || {}) : [];
  const sets = {}; for (const id of ids) { const m = /(?:TFT|DA_)(\d+)|(\d+)$/.exec(id); const k = m ? (m[1] || m[2]) : '?'; sets[k] = (sets[k] || 0) + 1; }
  console.log('DD', ver, f, r.status, ids.length, JSON.stringify(sets).slice(0, 200), ids.filter(i => /19/.test(i)).slice(0, 8).join(','));
}
// TFT 전용 Data Dragon 후보 주소들
for (const u of ['https://ddragon.leagueoflegends.com/api/tft/versions.json', 'https://ddragon.riotgames.com/tft/versions.json', 'https://ddragon.leagueoflegends.com/tft/versions.json', 'https://raw.githubusercontent.com/InFinity54/TFT_DDragon/main/README.md']) {
  const r = await get(u); console.log('TRY', u, r.status, r.text.slice(0, 300).replace(/\s+/g, ' '));
}
const cd = await get('https://raw.communitydragon.org/latest/cdragon/tft/ko_kr.json');
if (cd.ok) { const j = JSON.parse(cd.text); console.log('CDRAGON sets', Object.keys(j.sets || {}).join(','), (j.setData || []).map(s => s.number).filter((x, i, a) => a.indexOf(x) === i).join(',')); }
const cdp = await get('https://raw.communitydragon.org/pbe/cdragon/tft/ko_kr.json');
if (cdp.ok) { const j = JSON.parse(cdp.text); console.log('CDRAGON-PBE sets', Object.keys(j.sets || {}).join(',')); }
