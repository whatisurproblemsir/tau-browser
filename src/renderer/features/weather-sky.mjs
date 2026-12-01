import { setUiHtml } from '../ui-html.mjs';
import { Body, Illumination, MoonPhase } from '../vendor/astronomy-engine.mjs';

const GREETINGS = {
  ko: { morning: '좋은 아침입니다', afternoon: '좋은 오후입니다', evening: '좋은 저녁입니다', night: '좋은 밤입니다' },
  en: { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening', night: 'Good night' },
  ja: { morning: 'おはようございます', afternoon: 'こんにちは', evening: 'こんばんは', night: 'こんばんは' },
  zh: { morning: '早上好', afternoon: '下午好', evening: '傍晚好', night: '晚上好' },
  es: { morning: 'Buenos días', afternoon: 'Buenas tardes', evening: 'Buenas noches', night: 'Buenas noches' },
  de: { morning: 'Guten Morgen', afternoon: 'Guten Tag', evening: 'Guten Abend', night: 'Gute Nacht' },
};

export function weatherClock(date, lang, previousPeriod) {
  const hour = date.getHours();
  const period = hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return {
    period,
    greeting: (GREETINGS[lang] || GREETINGS.en)[period],
    moonrise: previousPeriod === 'evening' && hour === 22 && date.getMinutes() === 0,
  };
}

export function lunarDisk(date) {
  const illuminated = Illumination(Body.Moon, date).phase_fraction;
  const waxing = MoonPhase(date) < 180;
  const limb = waxing ? 1 : 0;
  // The apparent terminator is a half ellipse with its minor radius set by the phase.
  const width = Math.abs(1 - 2 * illuminated) * 48;
  const sweep = illuminated >= 0.5 ? limb : 1 - limb;
  const terminator = width < 0.005 ? 'L50 2' : 'A' + width.toFixed(3) + ' 48 0 0 ' + sweep + ' 50 2';
  return { illuminated, waxing, path: 'M50 2 A48 48 0 0 ' + limb + ' 50 98 ' + terminator + ' Z' };
}

export function updateWeatherClock(stage, lang, date = new Date()) {
  const sky = stage.querySelector('.weather-night-sky');
  const greeting = stage.querySelector('.weather-greeting');
  const clock = weatherClock(date, lang, stage.dataset.period);
  stage.dataset.period = clock.period;
  if (greeting && greeting.textContent !== clock.greeting) greeting.textContent = clock.greeting;
  if (!sky) return;
  if (clock.period !== 'night') {
    if (sky.firstChild) sky.replaceChildren();
    delete sky.dataset.lunarMinute;
    return;
  }
  const minute = String(Math.floor(date.getTime() / 60_000));
  if (sky.dataset.lunarMinute === minute) return;
  sky.dataset.lunarMinute = minute;
  const disk = lunarDisk(date);
  const percent = Math.round(disk.illuminated * 100);
  const label = lang === 'ko' ? '달의 밝은 면 ' + percent + '%' : 'Moon ' + percent + '% illuminated';
  if (!sky.firstElementChild) {
    setUiHtml(sky, '<svg class="weather-moon" viewBox="0 0 100 100" role="img"><circle cx="50" cy="50" r="48"/><path/></svg>');
    if (clock.moonrise) {
      const moon = sky.firstElementChild;
      moon.classList.add('rising');
      moon.addEventListener('animationend', () => moon.classList.remove('rising'), { once: true });
    }
  }
  const moon = sky.firstElementChild;
  moon.setAttribute('aria-label', label);
  moon.querySelector('path').setAttribute('d', disk.path);
}

