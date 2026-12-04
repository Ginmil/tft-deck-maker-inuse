// 12/4 INuse (B안): Community Dragon 에 새 세트가 아직 없을 때, 세트 데이터를 직접 만듦.
//  - 라이엇 공식 Data Dragon(tft-champion/trait/item): 이름·코스트·그림만 있음 (12월 개편 후 시너지 연결·단계·설명 없음)
//  - 랭크 경기 기록(tools/cache): 판마다 "어떤 챔피언이 있었고 어떤 시너지가 몇 명·몇 단계로 켜졌는지" → 챔피언↔시너지 연결, 시너지 단계
//  - 아이템 조합식·역할: 지금 세트 사본(data/set-snapshot.json)에서 같은 id 를 그대로 씀
// 결과: data/set-inferred.json 은 항상 갱신, data/set-snapshot.json 은 Community Dragon 사본이 이 세트보다 옛 세트일 때만 덮어씀.
//  (Community Dragon 이 이 세트를 올리면 snapshot-set.mjs 가 사본을 Community Dragon 기준으로 바꾸고, 추정본은 비교용으로 남음)
// 실행: node tools/infer-set.mjs  (collect.yml 이 수집 뒤에 실행. 네트워크 필요: Data Dragon)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ADAPTER_VERSION } from '../js/adapters/cdragon.js';
import { mirrorIcons } from './icons-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const SET = Number(process.env.SET_NUMBER || 19);
const QUEUE = 1100;
const OUT_INF = path.join(root, 'data', 'set-inferred.json');
const OUT_SNAP = path.join(root, 'data', 'set-snapshot.json');
const lc = s => String(s || '').toLowerCase();

// ---------- 1. Data Dragon ----------
const versions = await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json();
let V = null, dd = null;
for (const v of versions.slice(0, 4)) { // 최신 버전부터 이 세트 챔피언이 있는 버전을 찾음
  const champ = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/ko_KR/tft-champion.json`)).json().catch(() => null);
  if (champ && Object.keys(champ.data || {}).some(id => new RegExp(`${SET}(\\b|_|$)`).test(id))) {
    V = v;
    const get = async f => (await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/ko_KR/${f}.json`)).json()).data;
    dd = { champ: champ.data, trait: await get('tft-trait'), item: await get('tft-item') };
    break;
  }
}
if (!dd) { console.error(`Data Dragon 에서 세트 ${SET} 를 찾지 못했어요`); process.exit(1); }
const img = (group, file) => `https://ddragon.leagueoflegends.com/cdn/${V}/img/${group}/${file}`;
console.log(`Data Dragon ${V}: 챔피언 ${Object.keys(dd.champ).length} · 시너지 ${Object.keys(dd.trait).length} · 아이템 ${Object.keys(dd.item).length}`);

// ---------- 2. 경기 기록 ----------
const cacheDir = path.join(here, 'cache');
const boards = [];
const rarityOf = {}; // 챔피언 → 경기 기록 rarity 분포 (해금 챔피언 코스트 확인용)
for (const f of fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : []) {
  if (!f.endsWith('.json')) continue;
  let m; try { m = JSON.parse(fs.readFileSync(path.join(cacheDir, f), 'utf8')); } catch { continue; }
  const info = m?.info;
  if (!info || info.tft_set_number !== SET || info.queue_id !== QUEUE) continue;
  for (const p of info.participants || []) {
    const units = new Map(); // 같은 챔피언 두 개는 시너지 한 번
    for (const u of p.units || []) {
      const id = lc(u.character_id);
      const prev = units.get(id);
      units.set(id, { items: [...(prev?.items || []), ...(u.itemNames || [])], star: Math.max(prev?.star || 0, u.tier || 1) });
      ((rarityOf[id] ||= {})[u.rarity] = (rarityOf[id][u.rarity] || 0) + 1);
    }
    const traits = {};
    for (const t of p.traits || []) traits[lc(t.name)] = { n: t.num_units, tier: t.tier_current, total: t.tier_total, name: t.name };
    boards.push({ units, traits, placement: p.placement });
  }
}
if (boards.length < 400) { console.error(`세트 ${SET} 보드가 ${boards.length}개뿐이라 추정하기 일러요 (400개 이상 필요)`); process.exit(1); }
console.log(`경기 기록: 보드 ${boards.length}개`);

// 시너지 id ↔ Data Dragon 시너지 / 상징 아이템 → 시너지
const traitIds = new Map(); // lc → 원래 표기
for (const b of boards) for (const [k, t] of Object.entries(b.traits)) traitIds.set(k, t.name);
for (const id of Object.keys(dd.trait)) if (!traitIds.has(lc(id))) traitIds.set(lc(id), id);
const emblemTrait = {}; // 상징 아이템 lc → 시너지 lc
for (const id of Object.keys(dd.item)) {
  const m = /^(.*)_Emblem$/i.exec(id);
  if (m && traitIds.has(lc(m[1]))) emblemTrait[lc(id)] = lc(m[1]);
}

// ---------- 3. 챔피언 ↔ 시너지 ----------
// 시너지의 "챔피언 수" = 실제 인원 − 상징 개수. 챔피언 C 가 시너지 T 를 가졌다면 C 가 있는 판엔 T 가 늘 기록됨(인원 1 이상).
const champBoards = new Map();
for (const b of boards) for (const id of b.units.keys()) champBoards.set(id, (champBoards.get(id) || 0) + 1);
const residual = (b, t) => {
  let em = 0;
  for (const u of b.units.values()) for (const it of u.items) if (emblemTrait[lc(it)] === t) em++;
  return (b.traits[t]?.n || 0) - em;
};
const champTraits = new Map([...champBoards.keys()].map(c => [c, []]));
const report = [];
for (const t of traitIds.keys()) {
  // 후보: 그 챔피언이 있는 판의 97% 이상에서 이 시너지가 기록됨
  let cand = [...champBoards.keys()].filter(c => champBoards.get(c) >= 5 && boards.filter(b => b.units.has(c) && b.traits[t]?.n > 0).length / champBoards.get(c) >= 0.97);
  // 늘 같이 쓰는 챔피언(가짜 후보) 거르기: C 를 빼고 센 인원보다 실제가 평균 1 많아야 진짜
  for (let round = 0; round < 40 && cand.length; round++) {
    const score = cand.map(c => {
      let sum = 0, n = 0;
      for (const b of boards) if (b.units.has(c)) { sum += residual(b, t) - cand.filter(o => o !== c && b.units.has(o)).length; n++; }
      return { c, avg: sum / n };
    });
    const worst = score.sort((a, b) => a.avg - b.avg)[0];
    if (worst.avg >= 0.8) break;
    cand = cand.filter(c => c !== worst.c);
  }
  for (const c of cand) champTraits.get(c).push(traitIds.get(t));
  // 검증: 보드마다 (후보 챔피언 수 == 인원 − 상징) 인 비율
  const exact = boards.filter(b => b.traits[t]).filter(b => residual(b, t) === cand.filter(c => b.units.has(c)).length).length;
  const seen = boards.filter(b => b.traits[t]).length;
  report.push({ t: traitIds.get(t), champs: cand.length, match: seen ? exact / seen : 1, seen });
}
const weak = report.filter(r => r.seen >= 20 && r.match < 0.9);
// 진단: 인원이 안 맞는 시너지마다 (실제 − 계산) 분포와, 어긋난 판에 자주 있는 챔피언
for (const [c, n] of champBoards) if (!champTraits.get(c).length) {
  const base = c.replace(/^da_(19_)?/, '').replace(/19.*$/, '');
  const own = [...traitIds.keys()].filter(t => t.replace(/^da_(19_)?/, '').startsWith(base));
  const best = own.map(t => [t, boards.filter(b => b.units.has(c) && b.traits[t]).length]).sort((a, b) => b[1] - a[1])[0];
  if (best?.[1] > n * 0.3) { champTraits.get(c).push(traitIds.get(best[0])); console.log(`형태 챔피언 ${c}: 고유 시너지 ${traitIds.get(best[0])} (${(best[1] / n * 100).toFixed(0)}%)`); }
}
for (const r of weak) {
  const t = lc(r.t), cand = [...champTraits.keys()].filter(c => champTraits.get(c).includes(r.t));
  const diff = {}, withChamp = new Map();
  let bad = 0;
  for (const b of boards) {
    if (!b.traits[t]) continue;
    const d = residual(b, t) - cand.filter(c => b.units.has(c)).length;
    diff[d] = (diff[d] || 0) + 1;
    if (d !== 0) { bad++; for (const c of b.units.keys()) withChamp.set(c, (withChamp.get(c) || 0) + 1); }
  }
  const top = [...withChamp].map(([c, n]) => [c, n / bad, n / champBoards.get(c)]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log(`진단 ${r.t}: 후보 [${cand.join(',')}] 차이 ${JSON.stringify(diff)} · 어긋난 판에 자주: ${top.map(([c, a, b2]) => `${c} ${(a * 100).toFixed(0)}%(그 챔피언 판의 ${(b2 * 100).toFixed(0)}%)`).join(', ')}`);
}
// 진단: 시너지 기록이 아예 안 잡히는 챔피언(세라핀 등) — 그 챔피언이 있는 판에 자주 나오는 시너지
for (const [c, n] of champBoards) if (n >= 50 && !champTraits.get(c).length) {
  const tc = {};
  for (const b of boards) if (b.units.has(c)) for (const t of Object.keys(b.traits)) tc[t] = (tc[t] || 0) + 1;
  console.log(`진단 시너지 없음 ${c}: ` + Object.entries(tc).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, k]) => `${traitIds.get(t)} ${(k / n * 100).toFixed(0)}%`).join(', '));
}
console.log(`시너지 ${report.length}개 · 인원 맞는 비율 평균 ${(report.reduce((s, r) => s + r.match, 0) / report.length * 100).toFixed(1)}% · 90% 미만: ${weak.map(r => `${r.t} ${(r.match * 100).toFixed(0)}%`).join(', ') || '없음'}`);

// ---------- 4. 시너지 단계 ----------
// 별 개수로 세는 시너지(12/4 사용자: K/DA 는 별마다 +1 — 2성 레오나 + 1성 이블린 = K/DA 3): 인원 − 상징 = 후보 챔피언 별 합이면 starCount
const starCount = new Set();
for (const r of weak) {
  const t = lc(r.t), cand = [...champTraits.keys()].filter(c => champTraits.get(c).includes(r.t));
  let ok = 0, seen = 0;
  // 상징을 든 챔피언도 그 별만큼 (3성에게 K/DA 상징 → +3)
  const starsOf = b => { let s = 0; for (const [c, u] of b.units) if (cand.includes(c) || u.items.some(it => emblemTrait[lc(it)] === t)) s += u.star || 1; return s; };
  for (const b of boards) if (b.traits[t]) { seen++; if ((b.traits[t].n || 0) === starsOf(b)) ok++; }
  console.log(`별 합 검증 ${r.t}: ${(ok / seen * 100).toFixed(1)}% (${seen}판)`);
  if (seen >= 20 && ok / seen >= 0.8) starCount.add(t);
}
// 그래도 안 맞는 시너지(콜라보 — 판마다 랜덤)는 특수 규칙으로 표시 — 단계는 게임 화면과 같은 기록 인원 기준
const special = new Set(weak.filter(r => r.match < 0.5 && !starCount.has(lc(r.t))).map(r => lc(r.t)));
const traits = {};
for (const [t, id] of traitIds) {
  const byTier = {};
  let total = 0;
  for (const b of boards) {
    const x = b.traits[t];
    if (!x) continue;
    total = Math.max(total, x.total || 0);
    if (x.tier > 0) (byTier[x.tier] ||= []).push(x.n);
  }
  const bp = [];
  for (const tier of Object.keys(byTier).map(Number).sort((a, b) => a - b)) {
    const counts = {};
    for (const n of byTier[tier]) counts[n] = (counts[n] || 0) + 1;
    // 그 단계의 최소 인원 (한 판짜리 이상값은 무시)
    const ok = Object.entries(counts).filter(([, k]) => k >= 2 || byTier[tier].length < 5).map(([n]) => +n);
    if (ok.length) bp.push(Math.min(...ok));
  }
  const d = dd.trait[id] || Object.values(dd.trait).find(x => lc(x.id) === t);
  if (!bp.length && !d) continue;
  traits[id] = {
    id, name: d?.name || id,
    breakpoints: [...new Set(bp)].sort((a, b) => a - b),
    desc: `경기 기록으로 추정한 단계예요 (시너지 설명은 아직 없음)${total > bp.length ? ` · 단계 ${total}개 중 ${bp.length}개 확인` : ''}${special.has(t) ? ' · 챔피언 수 말고 다른 방식으로 인원이 늘어나는 시너지라 계산이 실제와 다를 수 있어요' : ''}`,
    ...(special.has(t) ? { special: true } : {}),
    ...(starCount.has(t) ? { starCount: true, desc: '챔피언 별 개수로 세는 시너지예요 (2성 1명 = 2). 단계는 경기 기록으로 추정 — 덱 계산은 보통 2성 기준' } : {}),
    icon: d ? img('tft-trait', d.image.full) : undefined,
  };
}

// ---------- 5. 아이템 (지금 사본에서 같은 id 를 이어 씀) ----------
let prev = null;
try { prev = JSON.parse(fs.readFileSync(OUT_SNAP, 'utf8')); } catch { /* 없음 */ }
const pd = prev?.data || {};
const prevById = new Map([...(pd.items || []), ...(pd.components || []), ...(pd.artifacts || []), ...(pd.radiants || [])].map(i => [lc(i.id), i]));
const ddItems = Object.values(dd.item);
const withIcon = (it, o) => ({ ...o, icon: img('tft-item', it.image.full) });
const kind = id => /_Emblem$/i.test(id) ? 'emblem' : /Component_/i.test(id) ? 'component' : /Artifact_/i.test(id) ? 'artifact' : /Radiant$/i.test(id) || /_Radiant/i.test(id) ? 'radiant' : /Consumable_|ZZ|UniqueItem|QuestItem/i.test(id) ? 'skip' : 'item';
const items = [], components = [], artifacts = [], radiants = [], emblems = [];
for (const it of ddItems) {
  const p = prevById.get(lc(it.id));
  const k = kind(it.id);
  if (k === 'emblem') { if (emblemTrait[lc(it.id)]) emblems.push(withIcon(it, { id: it.id, name: it.name, trait: traitIds.get(emblemTrait[lc(it.id)]), ids: [it.id] })); }
  else if (k === 'component') components.push(withIcon(it, { id: it.id, name: it.name }));
  else if (k === 'artifact') artifacts.push(withIcon(it, { id: it.id, name: it.name }));
  else if (k === 'radiant') radiants.push(withIcon(it, { id: it.id, name: it.name }));
  else if (k === 'item') items.push(withIcon(it, { id: it.id, name: it.name, role: p?.role || 'FLEX', ...(p?.recipe ? { recipe: p.recipe } : {}) }));
}
// 재료 순서는 예전 사본 순서(대검→활→…)를 따름
const compOrder = (pd.components || []).map(c => lc(c.id));
components.sort((a, b) => (compOrder.indexOf(lc(a.id)) + 1 || 99) - (compOrder.indexOf(lc(b.id)) + 1 || 99));
const itemInfo = {};
for (const it of ddItems) itemInfo[lc(it.id)] = { name: it.name, icon: img('tft-item', it.image.full) };
const recipes = {};
for (const it of items) if (it.recipe) recipes[lc(it.id)] = it.recipe;

// ---------- 6. 챔피언 ----------
const itemRole = new Map(items.map(i => [lc(i.id), i.role]));
const ddChamp = new Map(Object.values(dd.champ).map(c => [lc(c.id), c]));
const findDD = id => ddChamp.get(id) || [...ddChamp.values()].find(c => lc(c.id).replace(/da_|_|\d+/g, '') === id.replace(/da_|_|\d+/g, ''));
const champions = [];
const unmatched = [];
for (const [id, n] of champBoards) {
  const d = findDD(id);
  if (!d) { unmatched.push(id); continue; }
  const tally = { AD: 0, AP: 0, TANK: 0 };
  for (const b of boards) { const u = b.units.get(id); if (u) for (const it of u.items) { const r = itemRole.get(lc(it)); if (r in tally) tally[r]++; } }
  const role = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  const r = role[1] >= 5 ? role[0] : 'AD';
  const RARITY_COST = { 0: 1, 1: 2, 2: 3, 4: 4, 6: 5 };
  const ddCost = d.cost ?? d.tier;
  const rar = Object.entries(rarityOf[id] || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
  const unlock = ddCost > 5; // Data Dragon 은 해금 챔피언(조건을 달성해야 상점에 나옴)을 코스트 7로 표시
  champions.push({
    id: d.id, name: d.name, cost: unlock ? (RARITY_COST[rar] || 5) : ddCost, ...(unlock ? { unlock: true } : {}), traits: champTraits.get(id), base: d.name,
    role: r, range: r === 'TANK' ? 1 : 4, icon: img('tft-champion', d.image.full),
    ability: { name: '', desc: '' }, games: n,
    ...(champTraits.get(id).some(t => starCount.has(lc(t))) ? { weights: Object.fromEntries(champTraits.get(id).filter(t => starCount.has(lc(t))).map(t => [t, 2])) } : {}),
  });
}
// 경기에 아직 안 나온 Data Dragon 챔피언도 넣음 (시너지는 모름)
for (const d of ddChamp.values()) if (!champions.some(c => lc(c.id) === lc(d.id)) && new RegExp(`${SET}`).test(d.id))
  champions.push({ id: d.id, name: d.name, cost: Math.min(5, d.cost ?? d.tier), ...((d.cost ?? d.tier) > 5 ? { unlock: true } : {}), traits: [], base: d.name, role: 'AD', range: 4, icon: img('tft-champion', d.image.full), ability: { name: '', desc: '' }, games: 0 });
for (const c of champions.filter(c => c.unlock)) console.log(`해금 ${c.cost}코 ${c.name}: 경기 rarity ${JSON.stringify(rarityOf[lc(c.id)] || rarityOf[[...champBoards.keys()].find(k => findDD(k)?.id === c.id)] || {})}`);
if (unmatched.length) console.log(`Data Dragon 에 없는 경기 챔피언: ${unmatched.join(', ')}`);
champions.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'ko'));
// 챔피언 id 는 경기 기록 표기와 같게(대소문자) — 앱은 소문자로 비교
const usedTraits = new Set(champions.flatMap(c => c.traits).concat(emblems.map(e => e.trait)));
for (const k of Object.keys(traits)) if (!usedTraits.has(k)) delete traits[k];

const data = {
  source: 'inferred', set: { key: `TFTSet${SET}`, number: SET, name: `TFTSet${SET}` },
  traits, champions, itemInfo, recipes, components, artifacts, radiants, items, emblems,
  inferred: { ddragon: V, boards: boards.length, weakTraits: weak.map(r => r.t), at: new Date().toISOString() },
};
console.log(`만듦: 챔피언 ${champions.length}(경기 ${champions.filter(c => c.games).length}) · 시너지 ${Object.keys(traits).length} · 아이템 ${items.length} · 재료 ${components.length} · 상징 ${emblems.length}`);
for (const c of champions.slice(0, 200)) console.log(`  ${c.cost} ${c.name} ${c.role} [${c.traits.map(t => traits[t]?.name || t).join(', ')}] ${c.games}판`);
for (const t of Object.values(traits)) console.log(`  시너지 ${t.name}: ${t.breakpoints.join('/')}`);

const snap = { adapterVersion: ADAPTER_VERSION, source: `inferred: Data Dragon ${V} + 경기 ${boards.length}보드`, fetchedAt: new Date().toISOString(), data };
fs.writeFileSync(OUT_INF, JSON.stringify(snap));
if (!prev || (prev.data?.set?.number ?? 0) < SET || prev.data?.source === 'inferred') {
  await mirrorIcons(data);
  fs.writeFileSync(OUT_SNAP, JSON.stringify(snap));
  console.log('data/set-snapshot.json 을 추정본으로 바꿈');
} else console.log(`data/set-snapshot.json 은 이미 Community Dragon 세트 ${prev.data.set.number} — 추정본은 비교용으로만 저장`);
