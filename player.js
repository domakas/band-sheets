// The player. Everything about a song comes from songs/<id>/song.json (written by tools/site.py).
const $ = id => document.getElementById(id);
const STEMS = {guitar: 'Guitar', bass: 'Bass', drums: 'Drums', voice: 'Melody'};
const query = new URLSearchParams(location.search);
const id = /^[a-z0-9-]+$/.test(query.get('id') || '') ? query.get('id') : null;
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const narrow = matchMedia('(max-width:699px)');
const ICON = {Play: 'M7 4v16l13-8z', Pause: 'M6 4h4.5v16H6zM13.5 4H18v16h-4.5z'};

let song, dir, part, hear = 'all', loop = null, size = saved.get('size'), sheet;
let ctx, playing = false, ready = false, t0 = 0, at = 0, lastBar = -1, lastBeat = '', lock = null;
const gains = {}, bufs = {}, level = {}, muted = {};
let sources = [];
const mark = el('div', {id: 'mark'}), head = el('span', {className: 'head'});

const time = () => playing ? Math.max(at, ctx.currentTime - t0) : at;          // at = where playing started
const barAt = t => { let a = 0, z = song.starts.length - 1; while (a < z) { const m = (a + z + 1) >> 1; song.starts[m] <= t + 1e-4 ? a = m : z = m - 1; } return a; };
const endOf = bar => song.starts[bar + 1] ?? song.length;
const sectionAt = bar => Math.max(0, song.sections.findLastIndex(s => s[0] <= bar));
const sectionEnd = i => song.sections[i + 1]?.[0] ?? song.starts.length;        // the bar after its last one

function playButton(label) {
  $('play').innerHTML = ICON[label] ? `<svg width="20" height="20" viewBox="0 0 24 24"><path d="${ICON[label]}"/></svg>` : '';
  $('play').append(label);
}
function shape(frets) {                                                         // a small chord diagram
  if (!frets) return '';
  const n = frets.map(f => f === 'x' ? null : +f), used = n.filter(f => f), low = Math.max(...used, 0) > 4 ? Math.min(...used) : 1;
  let s = `<svg class="shape" viewBox="0 0 50 62" aria-hidden="true"><g fill="none" stroke-width="1.5">`;
  for (let i = 0; i < 6; i++) s += `<path d="M${5 + i * 8} 14v44"/>`;
  for (let i = 0; i < 5; i++) s += `<path d="M5 ${14 + i * 11}h40"${i || low > 1 ? '' : ' stroke-width="4"'}/>`;
  s += '</g><g stroke="none">';
  n.forEach((f, i) => { const x = 5 + i * 8;
    if (f) s += `<circle cx="${x}" cy="${14 + (f - low + .5) * 11}" r="4"/>`;
    else s += f === 0 ? `<circle cx="${x}" cy="6" r="2.6" fill="none" stroke="#14213a" stroke-width="1.5"/>` : `<path d="M${x - 2.5} 3.5l5 5m0-5l-5 5" stroke="#14213a" stroke-width="1.5"/>`; });
  return s + '</g></svg>';
}

/* ---- the sheet ---- */
function drawSheet() {
  const big = size ? size === 'big' : narrow.matches;
  sheet = big ? song.sheets[part].phone : song.sheets[part];
  $('size').textContent = big ? 'Fit page' : 'Big notes';
  $('sheet').replaceChildren(...sheet.pages.map(([w, h], i) => {
    const img = el('img', {src: `${dir}${part}${big ? '-phone' : ''}-${i + 1}.png`, width: w, height: h, alt: `${PARTS[part]} sheet, page ${i + 1}`});
    if (i > 1) img.loading = 'lazy';
    const p = el('div', {className: 'page'}, img); p.dataset.page = i; return p;
  }));
  $('pdf').href = dir + song.sheets[part].pdf;
  $('pdf').setAttribute('aria-label', `${PARTS[part]} sheet as PDF`);
  lastBar = -1; lastBeat = ''; paint(at > 0);
}
$('sheet').onclick = e => {                                                      // tap a bar to go there
  const p = e.target.closest('.page'); if (!p) return;
  const r = p.getBoundingClientRect(), x = 100 * (e.clientX - r.left) / r.width, y = 100 * (e.clientY - r.top) / r.height;
  let best, near = Infinity;
  sheet.bars.forEach(([page, l, t, w, h], i) => {
    if (page != p.dataset.page) return;
    const d = 1000 * Math.max(t - y, y - t - h, 0) + Math.max(l - x, x - l - w, 0);
    if (d < near) { near = d; best = i; }
  });
  if (best !== undefined) seek(song.starts[best]);
};
$('size').onclick = () => { size = $('size').textContent === 'Big notes' ? 'big' : 'page'; saved.set('size', size); drawSheet(); if (!at && !playing) scrollTo(0, 0); };
narrow.onchange = () => { if (song && !size) drawSheet(); };

let width = innerWidth;                                                          // phone turned: find the bar again
addEventListener('resize', () => { if (song && innerWidth !== width) { width = innerWidth; if (time() > 0) { lastBar = -1; paint(); } } });

/* ---- what is on screen while it plays ---- */
function paint(follow = true) {
  const t = Math.min(time(), song.length - .001), bar = barAt(t), a = song.starts[bar], z = endOf(bar);
  const quarter = (t - a) / (z - a) * song.beats[bar], beat = Math.floor(quarter);
  head.style.left = 100 * t / song.length + '%';
  $('time').textContent = `${clock(t)} / ${clock(song.length)}`;
  if (`${bar}:${beat}` !== lastBeat) {
    lastBeat = `${bar}:${beat}`;
    if ($('beats').childElementCount !== song.beats[bar]) $('beats').replaceChildren(...Array.from({length: song.beats[bar]}, () => el('i')));
    [...$('beats').children].forEach((b, i) => b.className = i === beat ? 'on' : '');
    const i = song.chords.findLastIndex(c => c[0] < bar || (c[0] === bar && c[1] <= quarter + .02)), c = song.chords[Math.max(i, 0)], n = song.chords[Math.max(i, 0) + 1];
    const played = part === 'guitar' ? 3 : 2;
    $('chord').textContent = c ? pretty(c[played]) : ''; $('next').textContent = n ? pretty(n[played]) : 'End';
    $('sounds').textContent = part === 'guitar' && song.capo && c ? `sounds ${pretty(c[2])}` : '';
    $('shape').innerHTML = part === 'guitar' && c ? shape(song.frets[c[3]]) : '';
  }
  if (bar === lastBar) return;
  const old = sheet.bars[lastBar], b = sheet.bars[bar], s = sectionAt(bar), from = song.sections[s]?.[0] ?? 0;
  lastBar = bar;
  $('bar').textContent = `Bar ${bar + 1}`;
  $('section').textContent = song.sections[s]?.[1] ?? '';
  $('count').textContent = `Bar ${bar - from + 1} of ${sectionEnd(s) - from}`;
  $('map').setAttribute('aria-valuenow', bar + 1);
  $('map').setAttribute('aria-valuetext', `Bar ${bar + 1}, ${$('section').textContent}`);
  $('sheet').children[b[0]].append(mark);
  ['left', 'top', 'width', 'height'].forEach((k, i) => mark.style[k] = b[i + 1] + '%');
  if (follow && (!old || old[0] !== b[0] || Math.abs(old[2] - b[2]) > .5)) {    // a new line: bring it under the yellow strip
    const sticky = getComputedStyle($('now')).position === 'sticky' && innerWidth < 1000 ? $('now').offsetHeight : 0;
    scrollTo({top: scrollY + mark.getBoundingClientRect().top - sticky - Math.min(56, innerHeight * .1), behavior: calm.matches ? 'auto' : 'smooth'});
  }
}

/* ---- sound ---- */
function stopSources() { sources.forEach(s => s.stop()); sources = []; }
function start(from) {
  stopSources();
  const when = ctx.currentTime + .06; t0 = when - from; at = from;
  sources = Object.keys(bufs).map(k => { const s = ctx.createBufferSource(); s.buffer = bufs[k]; s.connect(gains[k]); s.start(when, from); return s; });
  playing = true; playButton('Pause'); stayAwake();
}
function pause() { at = Math.min(time(), song.length); stopSources(); playing = false; playButton('Play'); lock?.release().catch(() => {}); lock = null; }
function seek(t) {
  at = Math.max(0, Math.min(t, song.length - .05));
  if (loop !== null) { loop = sectionAt(barAt(at)); drawLoop(); }
  if (playing) start(at);
  lastBar = -1; paint();
}
async function stayAwake() {                                                     // the screen must not go dark while playing
  try { if (navigator.wakeLock && !lock) { const l = await navigator.wakeLock.request('screen'); if (!playing) return l.release(); lock = l; l.onrelease = () => { if (lock === l) lock = null; }; } } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && playing) { stayAwake(); if (ctx.state !== 'running') ctx.resume(); } });
$('play').onclick = async () => {
  if (playing) return pause();
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}   // iPhone: play even with the ringer off
  await ctx.resume();
  if (playing) return;
  start(at >= song.length - .1 ? 0 : at); requestAnimationFrame(tick);
};
function tick() {
  if (!playing) return;
  const t = time();
  if (loop !== null) {
    const a = song.starts[song.sections[loop][0]], z = song.starts[sectionEnd(loop)] ?? song.length;
    if (t >= z) start(a);
  } else if (t >= song.length + 1.5) { pause(); at = 0; lastBar = -1; paint(); return; }
  paint(); requestAnimationFrame(tick);
}
function apply() { for (const k in gains) gains[k].gain.setTargetAtTime(muted[k] ? 0 : level[k] ** 2, ctx.currentTime, .015); }
function setHear(mode) {
  hear = mode;
  for (const k in STEMS) muted[k] = mode === 'only' ? k !== part : mode === 'without' ? k === part : false;
  apply(); drawControls();
}

/* ---- controls ---- */
function drawControls() {
  pick($('part'), PARTS, part, k => {
    part = k; saved.set('part', k); query.set('part', k); history.replaceState(null, '', '?' + query);
    if (hear !== 'custom') setHear(k === 'band' ? 'all' : hear); else drawControls();
    drawSheet();
  });
  pick($('hear'), {all: 'Everyone', without: `No ${PARTS[part].toLowerCase()}`, only: `Only ${PARTS[part].toLowerCase()}`}, hear, setHear);
  $('hear').hidden = part === 'band';
  for (const row of $('mixer').children) {
    const b = row.querySelector('button'), k = row.dataset.stem;
    b.textContent = muted[k] ? 'Off' : 'On'; b.setAttribute('aria-pressed', !muted[k]);
  }
}
for (const [k, name] of Object.entries(STEMS)) {
  level[k] = 1; muted[k] = false;
  const range = el('input', {type: 'range', min: 0, max: 1, step: .01, value: 1, oninput: e => { level[k] = +e.target.value; apply(); }});
  range.setAttribute('aria-label', `${name} volume`);
  const b = el('button', {type: 'button', onclick: () => { muted[k] = !muted[k]; hear = Object.values(muted).some(Boolean) ? 'custom' : 'all'; apply(); drawControls(); }});
  b.setAttribute('aria-label', `${name} on`);
  const row = el('div', {}, el('span', {textContent: name}), range, b); row.dataset.stem = k; $('mixer').append(row);
}
$('mix').onclick = () => { $('mixer').hidden = !$('mixer').hidden; $('mix').setAttribute('aria-expanded', !$('mixer').hidden); };
function drawLoop() {
  $('loop').setAttribute('aria-pressed', loop !== null);
  [...$('map').children].forEach((b, i) => b.classList.toggle('loop', i === loop));
}
$('loop').onclick = () => { if (!song) return; loop = loop === null ? sectionAt(barAt(time())) : null; drawLoop(); };
let drag = false;
const slide = e => {                                                             // tap a section: its start; drag: anywhere
  const r = $('map').getBoundingClientRect(), t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * song.length, bar = barAt(t);
  return drag === 'moved' ? song.starts[bar] : song.starts[song.sections[sectionAt(bar)][0]];
};
let downX = 0;
$('map').onpointerdown = e => { if (!song) return; drag = 'down'; downX = e.clientX; $('map').setPointerCapture(e.pointerId); };
$('map').onpointermove = e => { if (!drag) return; if (Math.abs(e.clientX - downX) > 6) drag = 'moved'; if (drag === 'moved') { const t = slide(e); if (barAt(t) !== lastBar) seek(t); } };
$('map').onpointerup = e => { if (drag === 'down') seek(slide(e)); drag = false; };
$('map').onpointercancel = () => { drag = false; };
$('map').onkeydown = e => {
  if (!song) return;
  const step = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1}[e.key];
  if (step) { e.preventDefault(); seek(song.starts[Math.max(0, Math.min(song.starts.length - 1, barAt(time()) + step))]); }
};
addEventListener('keydown', e => { if (e.code === 'Space' && ready && !e.target.closest('button,input,a')) { e.preventDefault(); $('play').click(); } });

/* ---- load ---- */
function fail(text) { $('player').classList.add('failed'); $('sheet').replaceChildren(el('p', {className: 'note', textContent: text})); }
async function load() {
  if (!id) { $('title').textContent = 'No song chosen'; return fail('Go back to the list and pick a song.'); }
  dir = `songs/${id}/`;
  try { const r = await fetch(dir + 'song.json', {cache: 'no-cache'}); if (!r.ok) throw 0; song = await r.json(); }
  catch { $('title').textContent = 'Song not found'; return fail('This song did not load. Check your connection, or go back to the list.'); }
  const wanted = query.get('part') || saved.get('part');
  part = wanted in PARTS ? wanted : 'guitar';
  document.title = `${song.title} – Band sheets`;
  $('title').textContent = song.title;
  $('facts').textContent = song.artist + (song.capo ? `, capo ${song.capo}` : '');
  $('map').append(...songMap(song.sections.map(([b, n]) => [song.starts[b], n]), song.length), head);
  fitMaps();
  $('map').setAttribute('aria-valuemax', song.starts.length);
  drawControls(); drawSheet();
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = .8; master.connect(ctx.destination);
    let n = 0; const names = Object.keys(STEMS);
    await Promise.all(names.map(async k => {
      gains[k] = ctx.createGain(); gains[k].connect(master);
      const r = await fetch(`${dir}${k}.mp3`); if (!r.ok) throw new Error(k);
      const data = await r.arrayBuffer();
      bufs[k] = await new Promise((yes, no) => ctx.decodeAudioData(data, yes, no));
      $('play').textContent = `Loading ${++n}/${names.length}`;
    }));
    ready = true; $('play').disabled = false; playButton('Play'); apply();
  } catch { $('play').textContent = 'No sound'; $('time').textContent = 'Reload the page'; }
}
load();
