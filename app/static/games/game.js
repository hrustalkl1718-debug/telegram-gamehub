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

const title = names[lang][id] || 'GameHub';
document.getElementById('title').textContent = title;

const words = lang === 'ru'
  ? {
      share: '📤 Поделиться игрой',
      shareResult: '🏆 Поделиться результатом',
      invite: '🎮 Играй в GameHub!',
      result: 'Мой результат',
      moves: 'Ходов',
      score: 'Очки'
    }
  : {
      share: '📤 Share game',
      shareResult: '🏆 Share result',
      invite: '🎮 Play GameHub!',
      result: 'My result',
      moves: 'Moves',
      score: 'Score'
    };

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

// Отправка статистики
fetch('/api/event', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    event: 'launch',
    game_id: id,
    lang
  })
}).catch(() => {});

// Создание кнопок
const btn = (label, fn) => {
  const b = document.createElement('button');
  b.className = 'action';
  b.textContent = label;
  b.onclick = fn;
  return b;
};

// ЗВУКОВАЯ СИСТЕМА
let audioContext = null;
let soundEnabled = true;

try {
  soundEnabled = localStorage.getItem('gamehub_sound') !== 'off';
} catch (_) {}

function initAudio() {
  const AudioContextClass =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) return null;

  if (!audioContext) {
    audioContext = new AudioContextClass();
  }

  if (audioContext.state === 'suspended') {
    audioContext.resume();
  }

  return audioContext;
}

function tone(frequency, duration = 0.12, type = 'sine', delay = 0) {
  if (!soundEnabled) return;

  const ctx = initAudio();
  if (!ctx) return;

  const oscillator = ctx.createOscillator();
  const volume = ctx.createGain();

  oscillator.type = type;
  oscillator.frequency.value = frequency;

  const start = ctx.currentTime + delay;

  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(0.12, start + 0.015);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  oscillator.connect(volume);
  volume.connect(ctx.destination);

  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function soundEffect(name) {
  if (!soundEnabled) return;

  switch (name) {
    case 'click':
      tone(520, 0.06);
      break;

    case 'start':
      tone(660, 0.12);
      tone(880, 0.18, 'sine', 0.13);
      break;

    case 'success':
      tone(523, 0.13);
      tone(659, 0.13, 'sine', 0.14);
      tone(784, 0.22, 'sine', 0.28);
      break;

    case 'error':
      tone(220, 0.2, 'triangle');
      break;

    case 'match':
      tone(660, 0.1);
      tone(990, 0.16, 'sine', 0.12);
      break;

    case 'target':
      tone(740, 0.07, 'square');
      break;

    case 'finish':
      tone(523, 0.15);
      tone(659, 0.15, 'sine', 0.17);
      tone(784, 0.15, 'sine', 0.34);
      tone(1047, 0.3, 'sine', 0.51);
      break;
  }
}

// Панель звука над игрой
const soundBar = document.createElement('div');
soundBar.className = 'sound-bar';

const soundButton = btn('', () => {
  soundEnabled = !soundEnabled;

  try {
    localStorage.setItem(
      'gamehub_sound',
      soundEnabled ? 'on' : 'off'
    );
  } catch (_) {}

  updateSoundButton();

  if (soundEnabled) {
    initAudio();
    soundEffect('success');
  }
});

soundButton.style.marginBottom = '14px';
soundButton.style.width = '100%';

function updateSoundButton() {
  soundButton.textContent = soundEnabled
    ? T.soundOn
    : T.soundOff;
}

soundBar.append(soundButton);
game.parentNode.insertBefore(soundBar, game);
updateSoundButton();

// Ссылки и публикация результатов
function gameUrl() {
  return location.href;
}

function shareTelegram(message) {
  const url =
    `https://t.me/share/url?url=${encodeURIComponent(gameUrl())}` +
    `&text=${encodeURIComponent(message)}`;

  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
  } else {
    window.open(url, '_blank');
  }
}

function addShareButton() {
  game.append(btn(words.share, () => {
    soundEffect('click');
    shareTelegram(`${words.invite} ${title}`);
  }));
}

function addResultButton(result) {
  game.append(btn(words.shareResult, () => {
    soundEffect('click');
    shareTelegram(
      `${words.result}: ${title} — ${result}. ${words.invite}`
    );
  }));
}

// Таймеры
let timers = [];

function later(fn, ms) {
  const timer = setTimeout(fn, ms);
  timers.push(timer);
  return timer;
}

function every(fn, ms) {
  const timer = setInterval(fn, ms);
  timers.push(timer);
  return timer;
}

function clearGameTimers() {
  timers.forEach(timer => {
    clearTimeout(timer);
    clearInterval(timer);
  });
  timers = [];
}

// ИГРА: РЕАКЦИЯ
function reaction() {
  clearGameTimers();

  game.innerHTML = `
    <p>${T.tap}</p>
    <div class="big" id="status">⚡</div>
    <p id="msg" class="muted"></p>
  `;

  let started = 0;
  let green = false;
  let finished = false;

  const area = game.querySelector('#status');
  const msg = game.querySelector('#msg');

  function reset() {
    clearGameTimers();
    green = false;
    finished = false;

    area.textContent = '⚡';
    area.style.color = '';
    msg.textContent = T.wait;

    later(() => {
      if (finished) return;

      green = true;
      started = performance.now();

      area.textContent = '🟢';
      area.style.color = '#27c77a';

      soundEffect('start');
    }, 1200 + Math.random() * 3000);
  }

  area.onclick = () => {
    if (finished) return;

    initAudio();

    if (!green) {
      finished = true;
      clearGameTimers();

      area.textContent = '❌';
      msg.textContent = T.early;

      soundEffect('error');
      return;
    }

    const ms = Math.round(performance.now() - started);

    green = false;
    finished = true;

    area.textContent = '🏁';
    msg.textContent = `${T.result}: ${ms} ${T.ms}`;

    soundEffect('success');
    addResultButton(`${ms} ${T.ms}`);
  };

  game.append(btn(T.again, () => {
    soundEffect('click');
    reset();
  }));

  addShareButton();
  reset();
}

// ИГРА: УГАДАЙ ЧИСЛО
function guess() {
  clearGameTimers();

  let n = Math.floor(Math.random() * 100) + 1;
  let tries = 0;
  let finished = false;

  game.innerHTML = `
    <p>${T.guess}</p>
    <input class="input" type="number" min="1" max="100"
      id="n" placeholder="1–100">
    <div id="msg" class="big">?</div>
    <p id="tries"></p>
  `;

  const input = game.querySelector('#n');

  game.append(btn(T.enter, () => {
    if (finished) return;

    initAudio();

    const v = Number(input.value);

    if (!v || v < 1 || v > 100) {
      soundEffect('error');
      return;
    }

    tries++;

    const m = game.querySelector('#msg');

    if (v === n) {
      finished = true;
      m.textContent = T.win + ' 🎉';

      game.querySelector('#tries').textContent =
        `${T.moves}: ${tries}`;

      soundEffect('finish');
      addResultButton(`${words.moves}: ${tries}`);
    } else {
      m.textContent = v < n ? T.higher : T.lower;
      soundEffect('click');
    }

    input.value = '';
  }));

  game.append(btn(T.again, () => {
    soundEffect('click');
    guess();
  }));

  addShareButton();
}

// ИГРА: ПАМЯТЬ
function memory() {
  clearGameTimers();

  const symbols = [
    '🍎', '🚀', '🐱', '⭐',
    '🎲', '🍀', '⚽', '🌈'
  ];

  const deck = [...symbols, ...symbols]
    .sort(() => Math.random() - 0.5);

  let open = [];
  let matched = 0;
  let moves = 0;
  let finished = false;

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
        finished ||
        b.classList.contains('open') ||
        b.disabled ||
        open.length === 2
      ) return;

      initAudio();
      soundEffect('click');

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

          soundEffect('match');

          if (matched === deck.length) {
            finished = true;

            game.querySelector('#moves').textContent +=
              ` — ${T.done} 🎉`;

            soundEffect('finish');
            addResultButton(`${words.moves}: ${moves}`);
          }
        } else {
          const pair = [...open];

          later(() => {
            pair.forEach(x => {
              x.b.textContent = '?';
              x.b.classList.remove('open');
            });

            open = [];
            soundEffect('error');
          }, 650);
        }
      }
    };

    grid.append(b);
  });

  game.append(btn(T.again, () => {
    soundEffect('click');
    memory();
  }));

  addShareButton();
}

// ИГРА: ПОЙМАЙ ЦЕЛЬ
function target() {
  clearGameTimers();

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

    let t = area.querySelector('button');

    if (!t) {
      t = document.createElement('button');
      area.append(t);
    }

    t.className = 'target';
    t.textContent = '🎯';

    t.style.left =
      Math.random() * Math.max(0, area.clientWidth - 60) + 'px';

    t.style.top =
      Math.random() * Math.max(0, area.clientHeight - 60) + 'px';

    t.onclick = () => {
      if (!active) return;

      initAudio();
      score++;

      game.querySelector('#score').textContent =
        `${T.score}: ${score}`;

      soundEffect('target');
      move();
    };
  }

  function finish() {
    if (!active) return;

    active = false;
    clearGameTimers();

    area.innerHTML =
      `<h2>${T.done}</h2><p>${T.score}: ${score}</p>`;

    soundEffect('finish');
    addResultButton(`${words.score}: ${score}`);
  }

  move();

  every(() => {
    left--;

    game.querySelector('#time').textContent =
      `${T.time}: ${left}`;

    if (left <= 0) finish();
  }, 1000);

  game.append(btn(T.again, () => {
    soundEffect('click');
    target();
  }));

  addShareButton();
}

// ИГРА: МАТЕМАТИЧЕСКИЙ СПРИНТ
function math() {
  clearGameTimers();

  let score = 0;
  let left = 30;
  let a, b;
  let finished = false;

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
    if (
      finished ||
      left <= 0 ||
      input.value.trim() === ''
    ) return;

    initAudio();

    if (Number(input.value) === a + b) {
      score++;
      game.querySelector('#msg').textContent = T.correct;
      soundEffect('success');
    } else {
      game.querySelector('#msg').textContent = T.wrong;
      soundEffect('error');
    }

    game.querySelector('#score').textContent =
      `${T.score}: ${score}`;

    next();
  }

  function finish() {
    if (finished) return;

    finished = true;
    clearGameTimers();

    game.innerHTML = `
      <h2>${T.done}</h2>
      <div class="big">${score}</div>
    `;

    soundEffect('finish');

    addResultButton(`${words.score}: ${score}`);

    game.append(btn(T.again, () => {
      math();
    }));

    addShareButton();
  }

  game.append(btn(T.enter, check));

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') check();
  });

  next();

  every(() => {
    left--;

    game.querySelector('#time').textContent =
      `${T.time}: ${left}`;

    if (left <= 0) finish();
  }, 1000);

  game.append(btn(T.again, () => {
    soundEffect('click');
    math();
  }));

  addShareButton();
}

({ reaction, guess, memory, target, math }[id] || reaction)();
