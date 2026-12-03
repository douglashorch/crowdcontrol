const axesEl = document.getElementById('axes');
const statusEl = document.getElementById('status');
const $ = (id) => document.getElementById(id);
const SECTIONS = { intro: 'Intro', build: 'Building', peak: 'Peak', groove: 'Groove', break: 'Breakdown', drop: 'Drop' };
let socket;
let retryMs = 500;

function build(axes) {
  axesEl.innerHTML = axes
    .map(
      (a) => `
    <section class="axis" data-id="${a.id}" aria-label="${a.name}">
      <div class="track"><div class="fill"></div><div class="dot"></div></div>
      <div class="buttons">
        <button data-dir="-1">${a.low}<span class="push"></span></button>
        <button data-dir="1">${a.high}<span class="push"></span></button>
      </div>
    </section>`
    )
    .join('');
}

// Where the song is.
function renderMusic(m) {
  $('now').hidden = !m?.running;
  if (!m?.running) return;
  $('section').textContent = SECTIONS[m.section] ?? '';
  $('where').textContent = m.dropIn !== null && m.dropIn !== undefined
    ? (m.dropIn <= 1 ? 'Drop now' : `Drop in ${m.dropIn} bars`)
    : m.bar && m.of ? `bar ${m.bar} of ${m.of}` : '';
  $('progress').style.width = m.bar && m.of ? Math.min(100, (m.bar / m.of) * 100) + '%' : '0';
}

function render(state) {
  renderMusic(state.music);
  statusEl.className = '';
  statusEl.textContent = state.people === 1 ? 'You are the only one here. It is all yours.' : `${state.people} people steering`;
  for (const [id, a] of Object.entries(state.axes)) {
    const el = axesEl.querySelector(`[data-id="${id}"]`);
    if (!el) continue;
    const pct = a.value * 100;
    el.querySelector('.dot').style.left = pct + '%';
    const fill = el.querySelector('.fill');
    fill.style.left = Math.min(50, pct) + '%';
    fill.style.width = Math.abs(pct - 50) + '%';
    // Underline on each button shows how hard the room is pushing that way right now.
    const total = Math.max(4, a.up + a.down);
    el.querySelector('[data-dir="-1"] .push').style.transform = `scaleX(${a.down / total})`;
    el.querySelector('[data-dir="1"] .push').style.transform = `scaleX(${a.up / total})`;
  }
}

axesEl.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button || socket?.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type: 'vote', axis: button.closest('.axis').dataset.id, dir: Number(button.dataset.dir) }));
  button.classList.remove('tapped');
  void button.offsetWidth; // restart the animation
  button.classList.add('tapped');
  navigator.vibrate?.(8);
});

function connect() {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  socket.onopen = () => (retryMs = 500);
  socket.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'hello') build(msg.axes);
    else if (msg.type === 'state') render(msg);
  };
  socket.onclose = () => {
    statusEl.className = 'offline';
    statusEl.textContent = 'Reconnecting…';
    setTimeout(connect, retryMs);
    retryMs = Math.min(retryMs * 2, 8000);
  };
}
connect();
// Phones suspend sockets when the screen locks; reconnect promptly on return.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && socket.readyState === WebSocket.CLOSED) connect();
});
