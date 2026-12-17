const p = new URLSearchParams(location.search);
const id = p.get('id') || 'reaction';
const lang = p.get('lang') === 'en' ? 'en' : 'ru';
const T = GAME_TEXT[lang];
const game = document.getElementById('game');

document.documentElement.lang = lang;
document.getElementById('back').textContent = T.back;

const names = {
  ru: {
    reaction: 'Реакция',
    guess: 'Угадай число',
    memory: 'Память',
    target: 'Поймай цель',
    math: 'Математический спринт'
  },
  en: {
    reaction: 'Reaction',
    guess: 'Guess the number',
    memory: 'Memory',
    target: 'Catch the target',
    math: 'Math sprint'
  }
};

document.getElementById('title').textContent =
  names[lang][id] || 'GameHub';

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

fetch('/api/event', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    event: 'launch',
    game_id: id,
    lang
  })
}).catch(() => {});

const btn = (label, fn) => {
  const b = document.createElement('button');
  b.className = 'action';
  b.textContent = label;
  b.onclick = fn;
  return b;
};

// ИГРА: РЕАКЦИЯ
function reaction() {
  game.innerHTML = `
    <p>${T.tap}</p>
    <div class="big" id="status">⚡</div>
    <p id="msg" class="muted"></p>
  `;

  let timer = null;
  let started = 0;
  let green = false;
  let finished = false;

  const area = game.querySelector('#status');
  const msg = game.querySelector('#msg');

  function reset() {
    clearTimeout(timer);

    green = false;
    finished = false;

    area.textContent = '⚡';
    area.style.color = '';
    msg.textContent = T.wait;

    timer = setTimeout(() => {
      green = true;
      started = performance.now();

      area.textContent = '🟢';
      area.style.color = '#27c77a';
    }, 1200 + Math.random() * 3000);
  }

  area.onclick = () => {
    if (finished) return;

    if (!green) {
      clearTimeout(timer);
      finished = true;

      area.textContent = '❌';
      msg.textContent = T.early;

      return;
    }

    const ms = Math.round(performance.now() - started);

    green = false;
    finished = true;

    area.textContent = '🏁';
    msg.textContent = `${T.result}: ${ms} ${T.ms}`;
  };

  game.append(btn(T.again, reset));

  reset();
}

// ИГРА: УГАДАЙ ЧИСЛО
function guess() {
  let n = Math.floor(Math.random() * 100) + 1;
  let tries = 0;

  game.innerHTML = `
    <p>${T.guess}</p>
    <input class="input" type="number" min="1" max="100"
      id="n" placeholder="1–100">
    <div id="msg" class="big">?</div>
    <p id="tries"></p>
  `;

  const input = game.querySelector('#n');

  game.append(btn(T.enter, () => {
    const v = Number(input.value);

    if (!v || v < 1 || v > 100) return;

    tries++;

    const m = game.querySelector('#msg');

    if (v === n) {
      m.textContent = T.win + ' 🎉';
      game.querySelector('#tries').textContent =
        `${T.moves}: ${tries}`;
    } else {
      m.textContent = v < n ? T.higher : T.lower;
    }

    input.value = '';
  }));

  game.append(btn(T.again, guess));
}

// ИГРА: ПАМЯТЬ
function memory() {
  const symbols = [
    '🍎', '🚀', '🐱', '⭐',
    '🎲', '🍀', '⚽', '🌈'
  ];

  const deck = [...symbols, ...symbols]
    .sort(() => Math.random() - 0.5);

  let open = [];
  let matched = 0;
  let moves = 0;

  game.innerHTML = `
    <p>${T.find}</p>
    <div class="cards"></div>
    <p id="moves">${T.moves}: 0</p>
  `;

  const grid = game.querySelector('.cards');

  deck.forEach(s => {
    const b = document.createElement('button');

    b.className = 'memory-card';
    b.textContent = '?';

    b.onclick = () => {
      if (
        b.classList.contains('open') ||
        b.disabled ||
        open.length === 2
      ) return;

      b.textContent = s;
      b.classList.add('open');

      open.push({ b, s });

      if (open.length === 2) {
        moves++;

        game.querySelector('#moves').textContent =
          `${T.moves}: ${moves}`;

        if (open[0].s === open[1].s) {
          open.forEach(x => x.b.disabled = true);
          matched += 2;
          open = [];

          if (matched === deck.length) {
            game.querySelector('#moves').textContent +=
              ` — ${T.done} 🎉`;
          }
        } else {
          setTimeout(() => {
            open.forEach(x => {
              x.b.textContent = '?';
              x.b.classList.remove('open');
            });

            open = [];
          }, 650);
        }
      }
    };

    grid.append(b);
  });

  game.append(btn(T.again, memory));
}

// ИГРА: ПОЙМАЙ ЦЕЛЬ
function target() {
  game.innerHTML = `
    <p>${T.target}</p>
    <div class="target-area"></div>
    <p id="score">${T.score}: 0</p>
    <p id="time">${T.time}: 20</p>
  `;

  const area = game.querySelector('.target-area');

  let score = 0;
  let left = 20;
  let active = true;

  function move() {
    if (!active) return;

    const t = area.querySelector('button') ||
      document.createElement('button');

    t.className = 'target';
    t.textContent = '🎯';
    t.style.left =
      Math.random() * Math.max(0, area.clientWidth - 60) + 'px';
    t.style.top =
      Math.random() * Math.max(0, area.clientHeight - 60) + 'px';

    t.onclick = () => {
      if (!active) return;

      score++;

      game.querySelector('#score').textContent =
        `${T.score}: ${score}`;

      move();
    };

    if (!t.parentNode) area.append(t);
  }

  move();

  const interval = setInterval(() => {
    left--;

    game.querySelector('#time').textContent =
      `${T.time}: ${left}`;

    if (left <= 0) {
      active = false;
      clearInterval(interval);

      area.innerHTML =
        `<h2>${T.done}</h2><p>${T.score}: ${score}</p>`;
    }
  }, 1000);

  game.append(btn(T.again, target));
}

// ИГРА: МАТЕМАТИЧЕСКИЙ СПРИНТ
function math() {
  let score = 0;
  let left = 30;
  let a, b;

  game.innerHTML = `
    <p>${T.math}</p>
    <div class="big" id="q"></div>
    <input class="input" type="number" id="ans">
    <p id="msg"></p>
    <p id="time">${T.time}: 30</p>
    <p id="score">${T.score}: 0</p>
  `;

  const input = game.querySelector('#ans');

  function next() {
    a = Math.ceil(Math.random() * 20);
    b = Math.ceil(Math.random() * 20);

    game.querySelector('#q').textContent =
      `${a} + ${b} = ?`;

    input.value = '';
    input.focus();
  }

  function check() {
    if (left <= 0 || input.value.trim() === '') return;

    if (Number(input.value) === a + b) {
      score++;
      game.querySelector('#msg').textContent = T.correct;
    } else {
      game.querySelector('#msg').textContent = T.wrong;
    }

    game.querySelector('#score').textContent =
      `${T.score}: ${score}`;

    next();
  }

  game.append(btn(T.enter, check));

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') check();
  });

  next();

  const interval = setInterval(() => {
    left--;

    game.querySelector('#time').textContent =
      `${T.time}: ${left}`;

    if (left <= 0) {
      clearInterval(interval);

      game.innerHTML = `
        <h2>${T.done}</h2>
        <div class="big">${score}</div>
      `;
    }
  }, 1000);

  game.append(btn(T.again, math));
}

({ reaction, guess, memory, target, math }[id] || reaction)();
