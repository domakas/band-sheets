// shared by the song list and the player
const PARTS = {guitar: 'Guitar', bass: 'Bass', drums: 'Drums', band: 'Full band'};
const pretty = s => s.replace(/([A-G])#/g, '$1♯').replace(/([A-G])b/g, '$1♭');
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const saved = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }};
function pick(box, items, current, click) {
  box.replaceChildren(...Object.entries(items).map(([k, label]) => {
    const b = el('button', {type: 'button', textContent: label, onclick: () => click(k)});
    b.setAttribute('aria-pressed', k === current); return b;
  }));
}
// the sections of a song as blocks: sections = [[start in seconds, name]]
function songMap(sections, length) {
  return sections.map(([t, name], i) => {
    const b = el('span', {textContent: name});
    b.style.setProperty('--w', (sections[i + 1]?.[0] ?? length) - t);
    if (/chorus/i.test(name) && !/pre/i.test(name)) b.className = 'hot';
    return b;
  });
}
// names that don't fit their block get shorter: Pre-chorus -> Pre, Verse 1 -> V1
function fitMap(map) {
  const short = n => n.replace(/^Pre-chorus/i, 'Pre').replace(/^Verse ?/i, 'V').replace(/^Chorus/i, 'Ch').replace(/^([^\W\d]{4})[^\W\d]+/, m => m.slice(0, 3));
  for (const b of map.children) {
    if (b.className === 'head') continue;
    b.title ||= b.textContent;
    for (const n of [b.title, short(b.title), '']) { b.textContent = n; if (b.scrollWidth <= b.clientWidth) break; }
  }
}
function fitMaps() { document.querySelectorAll('.map').forEach(fitMap); }
addEventListener('resize', fitMaps); document.fonts?.ready.then(fitMaps);
const facts = s => [pretty(s.key), `${Math.round(s.tempo)} bpm`, s.capo ? `Capo ${s.capo}` : 'No capo', clock(s.length)];
