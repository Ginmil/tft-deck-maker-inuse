const j = await (await fetch('https://raw.communitydragon.org/latest/cdragon/tft/ko_kr.json')).json();
const sd = j.setData || []; console.log('setData', sd.map(s => `${s.number}:${s.mutator}:${(s.champions||[]).length}`).join(' '));
console.log('sets keys', Object.keys(j.sets || {}).join(','));
const s19 = sd.filter(s => String(s.number) === '19');
for (const s of s19) {
  console.log('== mutator', s.mutator, 'name', s.name, 'champs', s.champions.length, 'traits', s.traits.length);
  console.log('champ sample', s.champions.slice(0, 6).map(c => `${c.apiName}/${c.name}/${c.cost}/${(c.traits||[]).join('+')}`).join(' | '));
  console.log('trait sample', s.traits.slice(0, 40).map(t => `${t.apiName}/${t.name}/${(t.effects||[]).map(e=>e.minUnits).join(',')}`).join(' | '));
  console.log('vars sample', JSON.stringify(s.champions.find(c=>c.cost===4)?.ability?.variables||[]).slice(0,300));
}
const items = j.items || []; const pre = {}; for (const it of items) { const p = (it.apiName||'').split('_')[0]; pre[p] = (pre[p]||0)+1; }
console.log('item prefixes', JSON.stringify(pre));
console.log('emblem19', items.filter(i => /19/.test(i.apiName) && /Emblem/i.test(i.apiName)).slice(0, 30).map(i => `${i.apiName}/${i.name}`).join(' | '));
