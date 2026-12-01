
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lunarDisk, weatherClock } from '../src/renderer/features/weather-sky.mjs';

test('weather greeting follows the four local time ranges and moonrise only plays at the night boundary', () => {
  const local = (h, m = 0) => new Date(2026, 10, 29, h, m);
  for (const [hour, expected] of [[4,'좋은 밤입니다'], [5,'좋은 아침입니다'], [12,'좋은 오후입니다'], [18,'좋은 저녁입니다'], [22,'좋은 밤입니다']]) {
    assert.equal(weatherClock(local(hour), 'ko').greeting, expected);
  }
  assert.equal(weatherClock(local(22), 'ko', 'evening').moonrise, true);
  assert.equal(weatherClock(local(22), 'ko', 'night').moonrise, false);
  assert.equal(weatherClock(local(22), 'ko').moonrise, false);
  assert.equal(weatherClock(local(22, 1), 'ko', 'evening').moonrise, false);
});

test('lunar drawing matches the illuminated fraction and direction around known phases', () => {
  // April 2024 primary phase dates (U.S. Naval Observatory).
  const cases = [
    ['2024-04-08T18:21:00Z', 0],
    ['2024-04-15T19:13:00Z', 0.5, true],
    ['2024-04-23T23:49:00Z', 1],
    ['2024-05-01T11:27:00Z', 0.5, false],
  ];
  for (const [date, expected, waxing] of cases) {
    const result = lunarDisk(new Date(date));
    assert(Math.abs(result.illuminated - expected) < 0.01, date);
    if (waxing !== undefined) assert.equal(result.waxing, waxing, date);
    assert(!/NaN|Infinity/.test(result.path), date);
  }
});

