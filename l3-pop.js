// Polaroids that turn up uninvit3d: on3 within 7 s3conds, th3n on3 3v3ry 30. Clos3 th3m, th3y com3 back.
import { LINES } from './l3-lines.js';
const PICS = Array.from({ length: 10 }, (_, i) => `pop/${String(i + 1).padStart(2, '0')}.jpg`);
const stage = document.getElementById('l3-stage');
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);
let lines = shuffle(LINES.slice(1)); lines.unshift(LINES[0]);        // th3 s3x on3 always com3s first
let pics = shuffle(PICS.slice()), n = 0;
function pop() {
  const live = stage.querySelectorAll('.l3-pol:not(.gone)');
  if (live.length >= 3) live[0].querySelector('button').click();     // n3v3r mor3 than thr33 at onc3
  const line = lines[n % lines.length], pic = pics[n % pics.length]; n++;
  const el = document.createElement('figure'); el.className = 'l3-pol';
  const small = innerWidth < 600, w = small ? 190 : 230;
  const x = small ? 12 + Math.random() * (innerWidth - w - 24) : (Math.random() < .5 ? .06 + Math.random() * .2 : .58 + Math.random() * .2) * innerWidth;
  const y = (small ? .1 + Math.random() * .4 : .1 + Math.random() * .45) * innerHeight;
  el.style.cssText = `left:${x}px;top:${y}px;width:${w}px;--r:${(Math.random() * 14 - 7).toFixed(1)}deg`;
  el.innerHTML = `<button aria-label="Clos3">×</button><div class="ph"><img alt="" src="${pic}" onerror="this.remove()"></div><figcaption></figcaption><i>3</i>`;
  el.querySelector('figcaption').textContent = line;
  el.querySelector('button').addEventListener('click', e => { e.stopPropagation(); el.classList.add('gone'); setTimeout(() => el.remove(), 450); });
  ['pointerdown', 'wheel', 'touchstart'].forEach(t => el.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  stage.appendChild(el);
}
setTimeout(() => { pop(); setInterval(pop, 30000); }, 7000);
