// The audience page: five mood pairs, each with a minus and a plus button, and where the song is. Talks to the
// relay's API (relay/api.js) with plain requests, so it runs on Vercel.
const PAIRS = [
  { axis: 'colour', name: 'Color', low: ['darker', 'Darker'], high: ['lighter', 'Lighter'] },
  { axis: 'energy', name: 'Intensity', low: ['calmer', 'Calmer'], high: ['intense', 'More intense'] },
  { axis: 'complexity', name: 'Complexity', low: ['simpler', 'Simpler'], high: ['busier', 'Busier'] },
  { axis: 'space', name: 'Space', low: ['intimate', 'Intimate'], high: ['vast', 'Vast'] },
  { axis: 'texture', name: 'Texture', low: ['smoother', 'Smoother'], high: ['grittier', 'Grittier'] },
]; // keep in step with shared/buttons.js
const BUTTONS = PAIRS.flatMap((p) => [p.low, p.high]).map(([id, label]) => ({ id, label }));
const SECTIONS = { intro: 'Intro', build: 'Building', peak: 'Peak', groove: 'Groove', break: 'Breakdown', drop: 'Drop' };
const $ = (id) => document.getElementById(id);

// One id per phone, so the relay can count one vote per second per phone.
const voter = localStorage.getItem('voter') ?? Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
localStorage.setItem('voter', voter);

// One row per mood: minus on the left, the mood's name, plus on the right.
$('buttons').innerHTML = PAIRS.map((p) => `
  <section class="pair" data-axis="${p.axis}">
    <button class="minus" data-id="${p.low[0]}" aria-label="${p.name} minus (${p.low[1]})"><span class="fill"></span><span class="sign">−</span></button>
    <div class="name">${p.name}</div>
    <button class="plus" data-id="${p.high[0]}" aria-label="${p.name} plus (${p.high[1]})"><span class="fill"></span><span class="sign">+</span></button>
  </section>`).join('');

$('buttons').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  fetch('api/vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voter, button: button.dataset.id }) }).catch(() => {});
  button.classList.remove('tapped');
  void button.offsetWidth; // restart the animation
  button.classList.add('tapped');
  navigator.vibrate?.(8);
});

function render({ music: m, voting }) {
  $('status').className = '';
  $('status').textContent = !m.running ? 'The music is not being steered right now.' : voting <= 1 ? 'Your votes steer the music.' : `${voting} people voting`;
  $('now').hidden = !m.running;
  $('buttons').classList.toggle('idle', !m.running);
  if (!m.running) {
    $('moved').textContent = '';
    return;
  }
  $('section').textContent = SECTIONS[m.section] ?? '';
  $('where').textContent = m.dropIn !== null ? (m.dropIn <= 1 ? 'Drop now' : `Drop in ${m.dropIn} bars`) : m.bar && m.of ? `bar ${m.bar} of ${m.of}` : '';
  $('progress').style.width = m.bar && m.of ? Math.min(100, (m.bar / m.of) * 100) + '%' : '0';
  const pushed = PAIRS.find((p) => p.low[0] === m.moved || p.high[0] === m.moved);
  $('moved').textContent = pushed ? `The room pushed ${pushed.name} ${pushed.low[0] === m.moved ? '−' : '+'}` : '';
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
