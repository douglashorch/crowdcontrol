// The audience page: the five categories (his ruling 2026-12-10), each a pair of
// buttons side by side with the word inside: the "less" side a darker shade of the
// category's colour, the "more" side a brighter one. The words are placeholders.
// The vote ids are the old ones (shared/buttons.js, relay/api.js count them), so
// only the words changed. The crowd hears the song; where it is shows only on the
// artist panel. Talks to the relay's API (relay/api.js) with plain requests, so it
// runs on Vercel.
const PAIRS = [
  { axis: 'colour', name: 'Tone', low: ['darker', 'Darker'], high: ['lighter', 'Brighter'] },
  { axis: 'energy', name: 'Intensity', low: ['calmer', 'Softer'], high: ['intense', 'Harder'] },
  { axis: 'space', name: 'Space', low: ['intimate', 'Smaller'], high: ['vast', 'Bigger'] },
  { axis: 'complexity', name: 'Motion', low: ['simpler', 'Tighter'], high: ['busier', 'Looser'] },
  { axis: 'texture', name: 'Grit', low: ['smoother', 'Cleaner'], high: ['grittier', 'Dirtier'] },
]; // the ids keep in step with shared/buttons.js
const BUTTONS = PAIRS.flatMap((p) => [p.low, p.high]).map(([id, label]) => ({ id, label }));
const $ = (id) => document.getElementById(id);

// One id per phone, so the relay can count one vote per second per phone.
const voter = localStorage.getItem('voter') ?? Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
localStorage.setItem('voter', voter);

// One block per category: its name, then the two buttons side by side.
$('buttons').innerHTML = PAIRS.map((p) => `
  <section class="pair" data-axis="${p.axis}" aria-label="${p.name}">
    <div class="name">${p.name}</div>
    <div class="row">
      <button class="less" data-id="${p.low[0]}"><span class="fill"></span><span class="word">${p.low[1]}</span></button>
      <button class="more" data-id="${p.high[0]}"><span class="fill"></span><span class="word">${p.high[1]}</span></button>
    </div>
  </section>`).join('');

// One press = one vote. Hold a button and it glows and keeps voting, one vote
// a little over a second apart (the relay counts one vote per phone per second,
// relay/api.js VOTE_GAP_MS), so holding counts as much as tapping fast.
const REPEAT_MS = 1100;
const HOLD_MS = 350; // how long a press lasts before it counts as a hold

function vote(button) {
  fetch('api/vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voter, button: button.dataset.id }) }).catch(() => {});
  button.classList.remove('tapped');
  void button.offsetWidth; // restart the animation
  button.classList.add('tapped');
  navigator.vibrate?.(8);
}

let held = null; // { button, pointerId, timers }
function release() {
  if (!held) return;
  clearTimeout(held.start);
  clearInterval(held.repeat);
  held.button.classList.remove('held');
  held = null;
}

$('buttons').addEventListener('pointerdown', (e) => {
  const button = e.target.closest('button');
  if (!button || (e.pointerType === 'mouse' && e.button !== 0)) return;
  release();
  vote(button);
  held = { button, pointerId: e.pointerId };
  held.start = setTimeout(() => {
    button.classList.add('held');
    held.repeat = setInterval(() => vote(button), REPEAT_MS);
  }, HOLD_MS);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  $('buttons').addEventListener(type, (e) => { if (held && e.pointerId === held.pointerId && (type !== 'pointerleave' || e.target === held.button)) release(); });
}
window.addEventListener('blur', release);
document.addEventListener('visibilitychange', release);
// The keyboard still works: Enter or Space on a button is one vote.
$('buttons').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (button && e.detail === 0) vote(button);
});
// A long press must not open the phone's text menu, look-up or search.
$('buttons').addEventListener('contextmenu', (e) => e.preventDefault());

function render({ music: m, voting }) {
  const open = m.running || m.open; // open: the artist plays, and the votes still move the effects
  $('status').className = '';
  $('status').textContent = !open ? 'The music is not being steered right now.' : voting <= 1 ? 'Your votes steer the music.' : `${voting} people voting`;
  $('buttons').classList.toggle('idle', !open);
  if (!open) {
    $('moved').textContent = '';
    return;
  }
  const pushed = PAIRS.find((p) => p.low[0] === m.moved || p.high[0] === m.moved);
  $('moved').textContent = pushed ? `The room went ${(pushed.low[0] === m.moved ? pushed.low[1] : pushed.high[1]).toLowerCase()}` : '';
  // Each button fills from the bottom as the room's votes build toward a nudge.
  for (const b of BUTTONS) $('buttons').querySelector(`[data-id="${b.id}"] .fill`).style.transform = `scaleY(${m.pressure?.[b.id] ?? 0})`;
}

let failures = 0;
async function poll() {
  try {
    const res = await fetch('api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    render(await res.json());
    failures = 0;
  } catch {
    failures += 1;
    $('status').className = 'offline';
    $('status').textContent = 'Reconnecting…';
  }
  setTimeout(poll, document.hidden ? 10_000 : Math.min(2000 * (1 + failures), 10_000));
}
poll();
