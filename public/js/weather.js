import { LAKE, slotOf } from './core.js';

const wxName = c => ((c >= 71 && c <= 77) || c === 85 || c === 86 ? '雪' : c >= 51 ? '雨' : c >= 2 ? '曇り' : '晴れ');
export const todayJST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addDays = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
export const daysAhead = date => Math.round((Date.parse(date) - Date.parse(todayJST())) / 864e5);

export async function fetchDay(date) {
  const ahead = daysAhead(date);
  if (ahead > 15) throw Error('予報は約2週間先までです。条件は手入力してください（水温は月別の目安を補完済み）');
  const host = ahead < -80 ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  const q = new URLSearchParams({
    latitude: LAKE.lat, longitude: LAKE.lng, start_date: addDays(date, -1), end_date: date, timezone: 'Asia/Tokyo', wind_speed_unit: 'ms',
    hourly: 'weather_code,precipitation,cloud_cover,shortwave_radiation,pressure_msl,wind_speed_10m,wind_direction_10m',
    daily: 'sunrise,sunset'
  });
  const res = await fetch(`${host}?${q}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw Error('Open-Meteoから取得できません。手入力してください');
  return parseDay(await res.json(), date);
}

export function parseDay(j, date) {
  const h = j.hourly;
  const rows = h.time.map((t, i) => ({ t, code: h.weather_code[i], rain: h.precipitation[i], cloud: h.cloud_cover[i], rad: h.shortwave_radiation[i], pressure: h.pressure_msl[i], speed: h.wind_speed_10m[i], deg: h.wind_direction_10m[i] }));
  const prev = rows.filter(r => !r.t.startsWith(date) && r.cloud != null);
  const day = rows.filter(r => r.t.startsWith(date));
  if (!day.some(r => r.speed != null)) throw Error('この日の気象データがまだありません。手入力してください');
  const rain = prev.reduce((s, r) => s + (r.rain || 0), 0);
  const prevWeather = !prev.length ? '不明' : rain >= 1 ? '雨' : prev.reduce((s, r) => s + r.cloud, 0) / prev.length >= 60 ? '曇り' : '晴れ';
  const i = j.daily.time.indexOf(date);
  const hm = s => (s ? +s.slice(11, 13) + +s.slice(14, 16) / 60 : undefined);
  return { rows, day, prevWeather, sunrise: hm(j.daily.sunrise?.[i]), sunset: hm(j.daily.sunset?.[i]) };
}

export function atClock(w, date, clock) {
  const hour = +clock.slice(0, 2) + +clock.slice(3, 5) / 60;
  const key = `${date}T${String(Math.min(23, Math.round(hour))).padStart(2, '0')}:00`;
  const i = w.rows.findIndex(r => r.t === key);
  const r = w.rows[i];
  if (!r || r.speed == null) return null;
  const before = w.rows[i - 24]?.pressure;
  return {
    weather: wxName(r.code), cloud: r.cloud, radiation: r.rad, pressure: Math.round(r.pressure),
    pressureDiff: before == null ? null : r.pressure - before,
    windDeg: Math.round(r.deg), windSpeed: Math.round(r.speed * 10) / 10,
    slot: slotOf(hour, w.sunrise, w.sunset), prevWeather: w.prevWeather
  };
}
export const hourlySummary = w => (w ? w.day.slice(4, 20).map(r => ({ h: +r.t.slice(11, 13), windDeg: r.deg, windSpeed: r.speed, pressure: r.pressure, cloud: r.cloud, rain: r.rain })) : []);
