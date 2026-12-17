const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const dict = {
  ru: {
    heroLabel: 'АРКАДА • ИГРЫ • РЕКОРДЫ',
    heading: 'Твоя игровая арена',
    subtitle: 'Проверь себя. Побей рекорд. Брось вызов друзьям!',
    sectionKicker: 'ВЫБИРАЙ ИГРУ',
    gamesHeading: 'Игровая коллекция',
    gameCount: '05 ИГР',
    play: 'Играть →',
    inviteTitle: 'Играть веселее вместе!',
    inviteText: 'Отправь GameHub друзьям и устройте соревнование.',
    inviteButton: '📤 Поделиться GameHub',
    support: '💜 Поддержать проект',
    supportText: 'Помогите нам создавать новые игры.',
    supportButton: 'Поддержать',
    footer: 'Играй. Развивайся. Побеждай.',
    items: [
      ['⚡', 'Реакция', 'Проверь скорость своей реакции.', 'reaction'],
      ['🔢', 'Угадай число', 'Найди загаданное число от 1 до 100.', 'guess'],
      ['🧠', 'Память', 'Найди все одинаковые пары.', 'memory'],
      ['🎯', 'Поймай цель', 'Лови цель и набирай очки за 20 секунд.', 'target'],
      ['➕', 'Математический спринт', 'Решай примеры на скорость.', 'math']
    ]
  },

  en: {
    heroLabel: 'ARCADE • GAMES • RECORDS',
    heading: 'Your gaming arena',
    subtitle: 'Test yourself. Beat the record. Challenge your friends!',
    sectionKicker: 'CHOOSE A GAME',
    gamesHeading: 'Game collection',
    gameCount: '05 GAMES',
    play: 'Play →',
    inviteTitle: 'Games are better together!',
    inviteText: 'Share GameHub with friends and start a competition.',
    inviteButton: '📤 Share GameHub',
    support: '💜 Support the project',
    supportText: 'Help us create more games.',
    supportButton: 'Support',
    footer: 'Play. Improve. Win.',
    items: [
      ['⚡', 'Reaction', 'Test your reaction speed.', 'reaction'],
      ['🔢', 'Guess the number', 'Find the hidden number from 1 to 100.', 'guess'],
      ['🧠', 'Memory', 'Find all matching pairs.', 'memory'],
      ['🎯', 'Catch the target', 'Catch the target and score in 20 seconds.', 'target'],
      ['➕', 'Math sprint', 'Solve equations as fast as you can.', 'math']
    ]
  }
};

const params = new URLSearchParams(location.search);
const select = document.getElementById('lang');

select.value = params.get('lang') === 'en' ? 'en' : 'ru';

function render() {
  const lang = select.value;
  const d = dict[lang];

  document.documentElement.lang = lang;

  document.getElementById('heroLabel').textContent = d.heroLabel;
  document.getElementById('heading').textContent = d.heading;
  document.getElementById('subtitle').textContent = d.subtitle;
  document.getElementById('sectionKicker').textContent = d.sectionKicker;
  document.getElementById('gamesHeading').textContent = d.gamesHeading;
  document.getElementById('gameCount').textContent = d.gameCount;
  document.getElementById('inviteTitle').textContent = d.inviteTitle;
  document.getElementById('inviteText').textContent = d.inviteText;
  document.getElementById('inviteButton').textContent = d.inviteButton;
  document.getElementById('supportTitle').textContent = d.support;
  document.getElementById('supportText').textContent = d.supportText;
  document.getElementById('footerText').textContent = d.footer;

  document.getElementById('games').innerHTML = d.items.map(x => `
    <a class="game-card"
       href="/games/game.html?id=${x[3]}&lang=${lang}">
      <div>
        <div class="emoji">${x[0]}</div>
        <h3>${x[1]}</h3>
        <p>${x[2]}</p>
      </div>
      <b>${d.play}</b>
    </a>
  `).join('');

  const supportLink = document.getElementById('supportLink');
  supportLink.textContent = d.supportButton;
}

select.addEventListener('change', () => {
  render();

  const url = new URL(location.href);
  url.searchParams.set('lang', select.value);
  history.replaceState({}, '', url);
});

document.getElementById('inviteButton').addEventListener('click', () => {
  const lang = select.value;
  const message = lang === 'ru'
    ? '🎮 Заходи в GameHub! Здесь есть быстрые игры и испытания. Попробуй побить мой рекорд!'
    : '🎮 Join GameHub! Play quick games and challenges. Try to beat my record!';

  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent('https://telegram-gamehub.onrender.com/games?lang=' + lang)}&text=${encodeURIComponent(message)}`;

  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, '_blank');
  }
});

render();

fetch('/api/config')
  .then(r => r.json())
  .then(c => {
    if (c.donate_enabled && c.donate_url) {
      const a = document.getElementById('supportLink');
      a.href = c.donate_url;
      a.classList.remove('hidden');
    }
  })
  .catch(() => {});
