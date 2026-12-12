// Written by Irmak Hakman — 2026-12-12 04:16
// Copyright (c) 2026 Irmak Hakman
// SPDX-License-Identifier: BUSL-1.1  (see LICENSE)

'use strict';

let masterPw = '';
let calView        = { type: 'month', month: 1, year: CAL_DEFAULT_YEAR };
let calCurrentDate = { frYear: CAL_DEFAULT_YEAR, frMonth: 1, frDay: 1, frFestival: '' };
let calEvents      = [];
let editingEventId = null;
let calPendingMedia = [];   // media descriptors staged for the open event modal

function genId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function esc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Escape a value for a single-quoted JS string inside an HTML attribute (see escJs note in esc.js).
function escJs(s) {
  return String(s == null ? '' : s)
    .replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r\n|\r|\n/g, '\\n')
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Auth ──────────────────────────────────────────────────────────────────────
// The shared DM gate (js/lib/auth-ui.js): maths captcha, lockout, and a session
// token kept in masterPw where the typed password used to go. A tab that is
// already logged in as DM unlocks without asking again.
const _gate = AuthUI.dmGate({
  capEl:   document.getElementById('gate-cap'),
  pwInput: document.getElementById('gate-pw'),
  errEl:   document.getElementById('gate-err'),
  onUnlock: async (token) => {
    masterPw = token;
    document.getElementById('gate').style.display = 'none';
    document.getElementById('main-content').style.display = '';
    applyTheme(localStorage.getItem('ev-theme') || 'dark-gold');
    await calLoad();
  },
});
function authenticate() { return _gate.submit(); }
_gate.start();

// ── Theme ─────────────────────────────────────────────────────────────────────
function applyTheme(name) {
  document.body.className = name === 'dark-gold' ? '' : 'theme-' + name;
  localStorage.setItem('ev-theme', name);
  const sel = document.getElementById('theme-sel');
  if (sel) sel.value = name;
}

// ── Load ──────────────────────────────────────────────────────────────────────
async function calLoad() {
  setSaveStatus('Loading…');
  try {
    const [stateRes, evRes] = await Promise.all([
      fetch('/api/calendar/state?_=' + Date.now(), { headers: { 'X-Master-Password': masterPw } }),
      fetch('/api/calendar/events?_=' + Date.now(), { headers: { 'X-Master-Password': masterPw } }),
    ]);
    if (stateRes.ok) calCurrentDate = await stateRes.json();
    if (evRes.ok)    calEvents       = await evRes.json();
    calView = frDateToView(calCurrentDate);
    await weatherLoadLog();
    setSaveStatus('');
  } catch (e) { setSaveStatus('Load error', true); console.error('calLoad:', e); }
  calRender();
}

function setSaveStatus(msg, isErr) {
  const el = document.getElementById('save-status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isErr ? 'var(--blood)' : 'var(--ash)';
}

// ── Render ────────────────────────────────────────────────────────────────────
// The day on show. Looking around the calendar is separate from the campaign
// date: only the buttons in the top bar move the campaign.
let calSelected = null;   // a date, or null when a whole month is on show

// The events list (js/lib/calendar-list.js) — grouping, search and filters.
const calList = calListCreate('dm', {
  toolsEl: 'cal-list-tools', listEl: 'cal-events-list', titleEl: 'cal-events-section-title',
  dm: true,
  events: () => calEvents,
  view: () => calView,
  selected: () => calSelected,
  today: () => calCurrentDate,
  mediaHTML: (media) => calRenderMedia(media),
  actionsHTML: (e) => `<div class="cal-event-actions">
      <button class="btn sm" onclick="calOpenEditEvent('${escJs(e.id)}')">Edit</button>
      <button class="btn danger sm" onclick="calConfirmDelete('${escJs(e.id)}')">Delete</button>
    </div>`,
  weatherHTML: (key) => (calWeather[key] ? weatherDayMarkHTML(calWeather[key], key) : ''),
  onPickDay: (d) => calSelectDate(d),
  // "Day" with no day chosen means the campaign's own day.
  onScope: (scope) => { if (scope === 'day' && !calSelected) { calSelected = { ...calCurrentDate }; calView = frDateToView(calSelected); calRenderNavTitle(); calRenderGrid(); } },
});

function calRender() {
  calRenderTodayBar();
  calRenderNavTitle();
  calRenderGrid();
  calRenderEventsList();
}

function calRenderTodayBar() {
  document.getElementById('cal-cur-date-display').textContent = frFormatDate(calCurrentDate);
  const yn = calCurrentDate.frYear ? frYearName(calCurrentDate.frYear) : '';
  document.getElementById('cal-cur-date-year').textContent = yn;
}

function calRenderNavTitle() {
  const dayEl = document.getElementById('cal-view-day');
  if (dayEl) dayEl.textContent = calSelected ? frFormatDate(calSelected) : 'Whole month';
  let title, subtitle;
  if (calView.type === 'festival') {
    title    = '✦ ' + frFestivalName(calView.festival);
    subtitle = frYearName(calView.year);
  } else {
    title    = frMonthTitle(calView.month);
    subtitle = frYearName(calView.year);
  }
  document.getElementById('cal-page-title').textContent    = title;
  document.getElementById('cal-page-subtitle').textContent = subtitle;
}

function calRenderGrid() {
  const area = document.getElementById('cal-grid-area');
  if (calView.type === 'festival') {
    const isToday = frDatesEqual(calCurrentDate, { frYear: calView.year, frFestival: calView.festival, frMonth: null, frDay: null });
    const fest = FR_FESTIVALS.find(f => f.key === calView.festival);
    const dots = calEventsForView().map(e =>
      `<span class="cal-dot ${e.isPublic?'pub':'priv'}" title="${esc(e.title)}"></span>`
    ).join('');
    const festKey = `${calView.year}-F-${calView.festival}`;
    const festWx  = calWeather[festKey];
    area.innerHTML = `
      <div class="cal-festival-row${isToday?' cal-is-today':''}${calSelected && calSelected.frFestival === calView.festival && calSelected.frYear === calView.year ? ' cal-selected' : ''}" onclick="calDayClick(null,null,'${calView.festival}')">
        <span class="cal-fest-icon"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-star"></use></svg></span>
        <span class="cal-fest-name">${esc(fest ? fest.name : calView.festival)}</span>
        ${dots ? `<div class="cal-fest-dots">${dots}</div>` : ''}
        ${isToday ? '<span class="cal-fest-mark">Today</span>' : ''}
        ${festWx ? weatherDayMarkHTML(festWx, festKey) : ''}
      </div>`;
    return;
  }

  // Month grid — 3 tendays × 10 days
  const evByDay = {};
  for (const e of calEventsForView()) {
    const k = e.frDay;
    if (!evByDay[k]) evByDay[k] = [];
    evByDay[k].push(e);
  }

  const TENDAY_LABELS = frWeekLabels();
  let rows = '';
  for (let td = 0; td < 3; td++) {
    let cells = `<td class="cal-tenday-lbl">${TENDAY_LABELS[td]}</td>`;
    for (let d = 1; d <= 10; d++) {
      const day = td * 10 + d;
      const isToday = frDatesEqual(calCurrentDate, { frYear: calView.year, frMonth: calView.month, frDay: day, frFestival: '' });
      const isSel   = frDatesEqual(calSelected, { frYear: calView.year, frMonth: calView.month, frDay: day, frFestival: '' });
      const dayEvs  = evByDay[day] || [];
      const dots    = dayEvs.map(e => `<span class="cal-dot ${e.isPublic?'pub':'priv'}" title="${esc(e.title)}"></span>`).join('');
      const wxKey   = `${calView.year}-${calView.month}-${day}`;
      const wx      = calWeather[wxKey];
      cells += `
        <td class="cal-day-cell${isToday?' cal-is-today':''}${isSel?' cal-selected':''}" onclick="calDayClick(${calView.month},${day},null)">
          <span class="cal-day-num">${day}</span>
          ${dots ? `<div class="cal-dots">${dots}</div>` : ''}
          ${wx ? weatherDayMarkHTML(wx, wxKey) : ''}
        </td>`;
    }
    rows += `<tr>${cells}</tr>`;
  }
  area.innerHTML = `<table class="cal-grid"><tbody>${rows}</tbody></table>`;
}

function calRenderEventsList() { calList.render(); }

// Render attachment thumbnails / players for a calendar event (DM view).
function calRenderMedia(media) {
  if (!Array.isArray(media) || !media.length) return '';
  const items = media.map(m => {
    if (m.type === 'image') return `<img class="cal-media-thumb" src="${esc(m.thumb || m.url)}" onclick="lightboxOpen('${escJs(m.url)}','image/jpeg')">`;
    if (m.type === 'audio') return `<audio class="cal-media-audio" controls preload="none" src="${esc(m.url)}"></audio>`;
    if (m.type === 'video') return `<video class="cal-media-video" controls preload="metadata" src="${esc(m.url)}"></video>`;
    return '';
  }).join('');
  return `<div class="cal-media-row">${items}</div>`;
}

// ── Navigation ────────────────────────────────────────────────────────────────
function calNavPage(dir) {
  calView = frNavigate(calView, dir);
  // Paging to another month leaves the selected day behind.
  calSelected = null;
  if (calList.state.scope === 'day') calList.state.scope = 'month';
  calRenderNavTitle();
  calRenderGrid();
  calRenderEventsList();
}

// Put one day on show (or none, for the whole month). Never touches the
// campaign date.
function calSelectDate(d) {
  calSelected = d ? { frYear: d.frYear, frMonth: d.frMonth ?? null, frDay: d.frDay ?? null, frFestival: d.frFestival || '' } : null;
  if (calSelected) { calView = frDateToView(calSelected); calList.state.scope = 'day'; }
  else if (calList.state.scope === 'day') calList.state.scope = 'month';
  calRenderNavTitle();
  calRenderGrid();
  calRenderEventsList();
}

// Step the day on show, starting from the campaign's day when none is chosen.
function calViewDay(dir) {
  const from = calSelected || calCurrentDate;
  calSelectDate(dir > 0 ? frNextDay(from) : frPrevDay(from));
}

function calGoToToday() { calSelectDate(calCurrentDate); }

// ── Campaign Date Controls ────────────────────────────────────────────────────
async function calSaveCurrentDate(newDate) {
  setSaveStatus('Saving…');
  try {
    const res = await fetch('/api/calendar/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
      // The label travels with it: the server words the notifications but only
      // this page knows the month and festival names.
      body: JSON.stringify({ ...newDate, dateLabel: frFormatDate(newDate) }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) { setSaveStatus('Save failed', true); return; }
    // If the campaign's own day was the one on show, keep showing the campaign's day.
    const following = calSelected && frDatesEqual(calSelected, calCurrentDate);
    calCurrentDate = newDate;
    if (following) { calSelected = { ...newDate }; calView = frDateToView(newDate); }
    // The server has just given the new day its weather.
    await weatherLoadLog();
    setSaveStatus(json.weather ? `Weather: ${weatherSummary(json.weather)}` : 'Saved');
    setTimeout(() => setSaveStatus(''), 6000);
    calRender();
  } catch { setSaveStatus('Save failed', true); }
}

function calNextDay() { calSaveCurrentDate(frNextDay(calCurrentDate)); }
function calPrevDay() { calSaveCurrentDate(frPrevDay(calCurrentDate)); }

// One date picker, two jobs: 'campaign' moves the campaign date, 'view' only
// changes the day on show.
let calJumpMode = 'campaign';
function calOpenJumpModal(mode) {
  calJumpMode = mode === 'view' ? 'view' : 'campaign';
  document.getElementById('cal-jump-title').textContent = calJumpMode === 'view' ? 'Go to a Date' : 'Set Campaign Date';
  document.getElementById('cal-jump-ok').textContent    = calJumpMode === 'view' ? 'Show' : 'Set Campaign Date';
  const d = (calJumpMode === 'view' && calSelected) || calCurrentDate;
  if (d.frFestival) {
    document.getElementById('cal-jump-type').value      = 'festival';
    document.getElementById('cal-jump-fest-year').value = d.frYear;
    document.getElementById('cal-jump-festival').value  = d.frFestival;
  } else {
    document.getElementById('cal-jump-type').value  = 'day';
    document.getElementById('cal-jump-year').value  = d.frYear;
    document.getElementById('cal-jump-month').value = d.frMonth || 1;
    document.getElementById('cal-jump-day').value   = d.frDay   || 1;
  }
  calToggleJumpType();
  document.getElementById('cal-jump-modal').style.display = 'flex';
}

function calCloseJumpModal() { document.getElementById('cal-jump-modal').style.display = 'none'; }

function calToggleJumpType() {
  const isFest = document.getElementById('cal-jump-type').value === 'festival';
  document.getElementById('cal-jump-day-fields').style.display      = isFest ? 'none' : '';
  document.getElementById('cal-jump-festival-fields').style.display = isFest ? ''     : 'none';
}

function calSetCurrentDate() {
  const type = document.getElementById('cal-jump-type').value;
  let newDate;
  if (type === 'festival') {
    newDate = {
      frYear: parseInt(document.getElementById('cal-jump-fest-year').value) || CAL_DEFAULT_YEAR,
      frMonth: null, frDay: null,
      frFestival: document.getElementById('cal-jump-festival').value,
    };
  } else {
    newDate = {
      frYear:    parseInt(document.getElementById('cal-jump-year').value)  || CAL_DEFAULT_YEAR,
      frMonth:   parseInt(document.getElementById('cal-jump-month').value) || 1,
      frDay:     Math.min(30, Math.max(1, parseInt(document.getElementById('cal-jump-day').value) || 1)),
      frFestival: '',
    };
  }
  calCloseJumpModal();
  if (calJumpMode === 'view') calSelectDate(newDate);
  else calSaveCurrentDate(newDate);
}

// ── Weather ───────────────────────────────────────────────────────────────────
// calWeather maps date-key → entry; drives the calendar hover tooltips. The
// weather modal edits weatherTargetDate (defaults to the campaign date, but a
// history click re-targets any past day). weatherDateKey / tooltip helpers live
// in js/lib/weather-ui.js.
let calWeather = {};
let weatherTargetDate = null;

async function weatherLoadLog() {
  try {
    const res = await fetch('/api/weather/log?_=' + Date.now(), { headers: { 'X-Master-Password': masterPw } });
    const log = res.ok ? await res.json() : [];
    calWeather = {};
    for (const e of log) calWeather[e.id] = e;
    weatherSetRegistry(calWeather);
    return log;
  } catch { return []; }
}

async function weatherOpenModal() {
  document.getElementById('weather-modal').style.display = 'flex';
  try {
    const cfgRes = await fetch('/api/weather/config?_=' + Date.now(), { headers: { 'X-Master-Password': masterPw } });
    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      document.getElementById('weather-session-normal').value = cfg.sessionNormal;
      document.getElementById('weather-l1-min').value = cfg.level1Min;
      document.getElementById('weather-l2-min').value = cfg.level2Min;
    }
  } catch (e) { console.error('weatherOpenModal:', e); }
  weatherRangeHelp();
  await weatherLoadLog();
  document.getElementById('weather-details').open = false;
  weatherSetTarget(calSelected || calCurrentDate);
  weatherRenderHistory();
}

function weatherCloseModal() { document.getElementById('weather-modal').style.display = 'none'; weatherHideTip(); }

// ── Roll date + level-range controls ──────────────────────────────────────────
function weatherToggleDateTypeView() {
  const fest = document.getElementById('weather-date-type').value === 'festival';
  document.getElementById('weather-date-day-fields').style.display  = fest ? 'none' : '';
  document.getElementById('weather-date-fest-fields').style.display = fest ? '' : 'none';
}
function weatherToggleDateType() { weatherToggleDateTypeView(); weatherOnDateChange(); }

function weatherReadDateInputs() {
  if (document.getElementById('weather-date-type').value === 'festival') {
    return {
      frYear: parseInt(document.getElementById('weather-date-fest-year').value) || CAL_DEFAULT_YEAR,
      frMonth: null, frDay: null,
      frFestival: document.getElementById('weather-date-festival').value,
    };
  }
  return {
    frYear: parseInt(document.getElementById('weather-date-year').value) || CAL_DEFAULT_YEAR,
    frMonth: parseInt(document.getElementById('weather-date-month').value) || 1,
    frDay: Math.min(30, Math.max(1, parseInt(document.getElementById('weather-date-day').value) || 1)),
    frFestival: '',
  };
}
// Date inputs changed → re-target and load that day's existing weather.
function weatherOnDateChange() {
  weatherTargetDate = weatherReadDateInputs();
  document.getElementById('weather-target-date').textContent = frFormatDate(weatherTargetDate);
  const existing = calWeather[weatherDateKey(weatherTargetDate)];
  if (existing) weatherFillForm(existing); else weatherClearForm();
  weatherRenderSummary();
}

// Point the editor at a date: reflect it into the date inputs, then load its
// existing weather (if any) into the form.
function weatherSetTarget(date) {
  weatherTargetDate = date;
  if (date.frFestival) {
    document.getElementById('weather-date-type').value      = 'festival';
    document.getElementById('weather-date-fest-year').value = date.frYear;
    document.getElementById('weather-date-festival').value  = date.frFestival;
  } else {
    document.getElementById('weather-date-type').value  = 'day';
    document.getElementById('weather-date-year').value  = date.frYear;
    document.getElementById('weather-date-month').value = date.frMonth || 1;
    document.getElementById('weather-date-day').value   = date.frDay || 1;
  }
  weatherToggleDateTypeView();
  document.getElementById('weather-target-date').textContent = frFormatDate(date);
  const existing = calWeather[weatherDateKey(date)];
  if (existing) weatherFillForm(existing); else weatherClearForm();
  weatherRenderSummary();
}

// The top of the weather window: the day in pictures and words, then the
// numbers. Everything that changes them is below, behind "Edit details".
function weatherRenderSummary() {
  const e = weatherTargetDate ? calWeather[weatherDateKey(weatherTargetDate)] : null;
  document.getElementById('weather-roll-lbl').textContent = e ? 'Roll again' : 'Roll';
  document.getElementById('weather-today-link').style.display =
    frDatesEqual(weatherTargetDate, calCurrentDate) ? 'none' : '';
  document.getElementById('weather-summary').innerHTML = e
    ? `<div class="wx-now-main">${weatherIconsHTML(e, 34)}<span class="wx-now-line">${esc(weatherSummary(e))}</span></div>`
      + `<div class="wx-now-words">${esc(e.description || '')}</div>`
      + `<div class="wx-now-detail">${esc(e.detail || '')}</div>`
    : '<div class="cal-empty">No weather for this day yet. It is rolled by itself when the campaign date moves onto a day.</div>';
}
function weatherUseCurrentDate() { weatherSetTarget(calCurrentDate); }

// Clamp the two thresholds (1 ≤ l1 ≤ l2 ≤ 20), refresh the range hint, persist.
function weatherOnThresholds() {
  let l1 = parseInt(document.getElementById('weather-l1-min').value);
  let l2 = parseInt(document.getElementById('weather-l2-min').value);
  l1 = Math.min(20, Math.max(1, Number.isFinite(l1) ? l1 : 15));
  l2 = Math.min(20, Math.max(l1, Number.isFinite(l2) ? l2 : 18));
  document.getElementById('weather-l1-min').value = l1;
  document.getElementById('weather-l2-min').value = l2;
  weatherRangeHelp();
  fetch('/api/weather/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
    body: JSON.stringify({ level1Min: l1, level2Min: l2 }),
  }).catch(e => console.error('weatherOnThresholds:', e));
}
function weatherRangeHelp() {
  const l1 = parseInt(document.getElementById('weather-l1-min').value) || 15;
  const l2 = parseInt(document.getElementById('weather-l2-min').value) || 18;
  const rng = (a, b) => a > b ? 'never' : a === b ? String(a) : `${a}–${b}`;
  document.getElementById('weather-range-help').textContent =
    `Normal ${rng(1, l1 - 1)} · Level 1 ${rng(l1, l2 - 1)} · Level 2 ${rng(l2, 20)}`;
}

function weatherFillForm(e) {
  document.getElementById('weather-temp-level').value  = e.temperature.level || 'normal';
  document.getElementById('weather-temp-value').value  = e.temperature.value;
  document.getElementById('weather-wind-value').value  = e.wind.value || 'Normal';
  document.getElementById('weather-precip-value').value = e.precipitation.value || 'None';
}
function weatherClearForm() {
  document.getElementById('weather-temp-level').value  = 'normal';
  document.getElementById('weather-temp-value').value  = parseInt(document.getElementById('weather-session-normal').value) || 60;
  document.getElementById('weather-wind-value').value  = 'Normal';
  document.getElementById('weather-precip-value').value = 'None';
}
// When the temperature level is set back to Normal, reset the value to the base.
function weatherOnTempLevel() {
  if (document.getElementById('weather-temp-level').value === 'normal') {
    document.getElementById('weather-temp-value').value = parseInt(document.getElementById('weather-session-normal').value) || 60;
  }
}

async function weatherSaveConfig() {
  const n = parseInt(document.getElementById('weather-session-normal').value);
  if (!Number.isFinite(n)) return;
  try {
    await fetch('/api/weather/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
      body: JSON.stringify({ sessionNormal: n }),
    });
  } catch (e) { console.error('weatherSaveConfig:', e); }
}

async function weatherRoll() {
  const n = parseInt(document.getElementById('weather-session-normal').value);
  if (!Number.isFinite(n)) { setSaveStatus('Enter a Session Normal value', true); return; }
  weatherTargetDate = weatherReadDateInputs();   // honour any just-typed date
  const btn = document.getElementById('weather-roll-btn');
  btn.disabled = true;
  try {
    const res = await fetch('/api/weather/roll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
      body: JSON.stringify({
        date: weatherTargetDate,
        sessionNormal: n,
        level1Min: parseInt(document.getElementById('weather-l1-min').value),
        level2Min: parseInt(document.getElementById('weather-l2-min').value),
        dateLabel: frFormatDate(weatherTargetDate),
      }),
    });
    if (!res.ok) { setSaveStatus('Weather roll failed', true); return; }
    weatherFillForm(await res.json());
    await weatherLoadLog();
    weatherRenderHistory();
    weatherRenderSummary();
    calRenderEventsList();
    calRenderGrid();
  } catch (e) { console.error('weatherRoll:', e); setSaveStatus('Weather roll failed', true); }
  finally { btn.disabled = false; }
}

// Derive a severity level from a chosen wind / precipitation value.
function _weatherWindLevel(v) { return v === 'Strong' ? 'level2' : v === 'Light' ? 'level1' : 'normal'; }
function _weatherPrecipLevel(v) {
  const s = String(v).toLowerCase();
  if (s.startsWith('heavy')) return 'level2';
  if (s.startsWith('light')) return 'level1';
  return 'normal';
}

async function weatherSave() {
  const tempVal = parseInt(document.getElementById('weather-temp-value').value);
  if (!Number.isFinite(tempVal)) { setSaveStatus('Enter a temperature', true); return; }
  weatherTargetDate = weatherReadDateInputs();   // honour any just-typed date
  const windVal   = document.getElementById('weather-wind-value').value;
  const precipVal = document.getElementById('weather-precip-value').value;
  const body = {
    date: weatherTargetDate,
    dateLabel: frFormatDate(weatherTargetDate),
    sessionNormal: parseInt(document.getElementById('weather-session-normal').value) || 60,
    temperature:   { level: document.getElementById('weather-temp-level').value, value: tempVal },
    wind:          { level: _weatherWindLevel(windVal), value: windVal },
    precipitation: { level: _weatherPrecipLevel(precipVal), value: precipVal },
  };
  try {
    const res = await fetch('/api/weather/set', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
      body: JSON.stringify(body),
    });
    if (!res.ok) { setSaveStatus('Weather save failed', true); return; }
    setSaveStatus('Weather saved');
    setTimeout(() => setSaveStatus(''), 1500);
    await weatherLoadLog();
    weatherRenderHistory();
    weatherRenderSummary();
    calRenderEventsList();
    calRenderGrid();
  } catch (e) { console.error('weatherSave:', e); setSaveStatus('Weather save failed', true); }
}

async function weatherDeleteEntry(id) {
  try {
    await fetch('/api/weather/log/' + encodeURIComponent(id), {
      method: 'DELETE', headers: { 'X-Master-Password': masterPw },
    });
    await weatherLoadLog();
    weatherRenderHistory();
    weatherRenderSummary();
    calRenderEventsList();
    calRenderGrid();
  } catch (e) { console.error('weatherDeleteEntry:', e); }
}

function weatherRenderHistory() {
  const el = document.getElementById('weather-history');
  const log = Object.values(calWeather);
  if (!log.length) {
    el.innerHTML = '<div style="font-size:calc(12px * var(--fs, 1));color:var(--ash);padding:calc(6px*var(--fs, 1)) 0">No weather recorded yet.</div>';
    return;
  }
  el.innerHTML = log.map(e => `
    <div style="display:flex;justify-content:space-between;gap:calc(8px*var(--fs, 1));align-items:center;padding:calc(5px*var(--fs, 1)) 0;border-bottom:1px solid var(--rule);font-size:calc(12px * var(--fs, 1))">
      <span style="flex:1;min-width:0;cursor:pointer" onclick="weatherEditFromHistory('${escJs(e.id)}')" title="Edit this day">
        ${weatherIconSpan(weatherTempIconClass(e), 18)}
        <b style="margin-left:calc(4px*var(--fs, 1))">${esc(e.dateLabel || frFormatDate(e))}</b>
        <span style="color:var(--ash)"> — ${esc(weatherSummary(e))}</span>
      </span>
      <button class="btn sm" style="flex-shrink:0" onclick="weatherDeleteEntry('${escJs(e.id)}')" title="Delete"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-close"></use></svg></button>
    </div>`).join('');
}

function weatherEditFromHistory(id) {
  const e = calWeather[id];
  if (!e) return;
  weatherSetTarget({ frYear: e.frYear, frMonth: e.frMonth, frDay: e.frDay, frFestival: e.frFestival || '' });
}

// ── Events CRUD ───────────────────────────────────────────────────────────────
function calEventsForView() {
  if (calView.type === 'festival') {
    return calEvents.filter(e => e.frFestival === calView.festival && e.frYear === calView.year);
  }
  return calEvents.filter(e => !e.frFestival && e.frMonth === calView.month && e.frYear === calView.year);
}

// Clicking a day shows that day; clicking it again goes back to the month.
function calDayClick(month, day, festival) {
  const d = festival
    ? { frYear: calView.year, frMonth: null, frDay: null, frFestival: festival }
    : { frYear: calView.year, frMonth: month, frDay: day, frFestival: '' };
  calSelectDate(frDatesEqual(calSelected, d) ? null : d);
}

function calOpenAddEvent() {
  if (calSelected) {
    calOpenAddEventOn(calSelected.frYear, calSelected.frMonth, calSelected.frDay, calSelected.frFestival || null);
  } else if (calView.type === 'festival') {
    calOpenAddEventOn(calView.year, null, null, calView.festival);
  } else {
    calOpenAddEventOn(calView.year, calView.month, 1, null);
  }
}

function calOpenAddEventOn(year, month, day, festival) {
  editingEventId = null;
  document.getElementById('cal-modal-title').textContent = 'Add Event';
  document.getElementById('cal-ev-delete-btn').style.display = 'none';
  document.getElementById('cal-ev-title').value = '';
  document.getElementById('cal-ev-desc').value  = '';
  document.getElementById('cal-ev-type').value  = 'event';
  document.getElementById('cal-ev-public').checked = false;
  calPendingMedia = [];
  document.getElementById('cal-ev-media-input').value = '';
  calRenderPendingMedia();

  if (festival) {
    document.getElementById('cal-ev-date-type').value  = 'festival';
    document.getElementById('cal-ev-fest-year').value  = year;
    document.getElementById('cal-ev-festival').value   = festival;
  } else {
    document.getElementById('cal-ev-date-type').value  = 'day';
    document.getElementById('cal-ev-year').value       = year;
    document.getElementById('cal-ev-month').value      = month || calView.month || 1;
    document.getElementById('cal-ev-day').value        = day   || 1;
  }
  calToggleDateType();
  document.getElementById('cal-event-modal').style.display = 'flex';
  setTimeout(() => document.getElementById('cal-ev-title').focus(), 50);
}

function calOpenEditEvent(id) {
  const ev = calEvents.find(e => e.id === id);
  if (!ev) return;
  editingEventId = id;
  document.getElementById('cal-modal-title').textContent    = 'Edit Event';
  document.getElementById('cal-ev-delete-btn').style.display = '';
  document.getElementById('cal-ev-title').value   = ev.title;
  document.getElementById('cal-ev-desc').value    = ev.description || '';
  document.getElementById('cal-ev-type').value    = ev.eventType || 'event';
  document.getElementById('cal-ev-public').checked = !!ev.isPublic;
  calPendingMedia = Array.isArray(ev.media) ? ev.media.slice() : [];
  document.getElementById('cal-ev-media-input').value = '';
  calRenderPendingMedia();

  if (ev.frFestival) {
    document.getElementById('cal-ev-date-type').value = 'festival';
    document.getElementById('cal-ev-fest-year').value = ev.frYear;
    document.getElementById('cal-ev-festival').value  = ev.frFestival;
  } else {
    document.getElementById('cal-ev-date-type').value = 'day';
    document.getElementById('cal-ev-year').value      = ev.frYear;
    document.getElementById('cal-ev-month').value     = ev.frMonth || 1;
    document.getElementById('cal-ev-day').value       = ev.frDay   || 1;
  }
  calToggleDateType();
  document.getElementById('cal-event-modal').style.display = 'flex';
}

function calCloseEventModal() {
  document.getElementById('cal-event-modal').style.display = 'none';
  editingEventId = null;
}

function calToggleDateType() {
  const isFest = document.getElementById('cal-ev-date-type').value === 'festival';
  document.getElementById('cal-ev-day-fields').style.display      = isFest ? 'none' : '';
  document.getElementById('cal-ev-festival-fields').style.display = isFest ? ''     : 'none';
}

async function calSaveEvent() {
  const title = document.getElementById('cal-ev-title').value.trim();
  if (!title) { document.getElementById('cal-ev-title').focus(); return; }

  const type = document.getElementById('cal-ev-date-type').value;
  let ev;
  if (type === 'festival') {
    ev = {
      title,
      description: document.getElementById('cal-ev-desc').value.trim(),
      frYear:      parseInt(document.getElementById('cal-ev-fest-year').value) || CAL_DEFAULT_YEAR,
      frMonth:     null,
      frDay:       null,
      frFestival:  document.getElementById('cal-ev-festival').value,
      isPublic:    document.getElementById('cal-ev-public').checked,
      eventType:   document.getElementById('cal-ev-type').value,
      media:       calPendingMedia,
    };
  } else {
    ev = {
      title,
      description: document.getElementById('cal-ev-desc').value.trim(),
      frYear:      parseInt(document.getElementById('cal-ev-year').value)  || CAL_DEFAULT_YEAR,
      frMonth:     parseInt(document.getElementById('cal-ev-month').value) || 1,
      frDay:       Math.min(30, Math.max(1, parseInt(document.getElementById('cal-ev-day').value) || 1)),
      frFestival:  '',
      isPublic:    document.getElementById('cal-ev-public').checked,
      eventType:   document.getElementById('cal-ev-type').value,
      media:       calPendingMedia,
    };
  }

  setSaveStatus('Saving…');
  try {
    let res;
    if (editingEventId) {
      res = await fetch(`/api/calendar/events/${editingEventId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
        body: JSON.stringify(ev),
      });
    } else {
      ev.id = genId();
      res = await fetch('/api/calendar/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
        body: JSON.stringify(ev),
      });
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) { setSaveStatus('Save failed', true); return; }
    setSaveStatus('Saved');
    setTimeout(() => setSaveStatus(''), 2000);
    calCloseEventModal();
    await calRefreshEvents();
  } catch { setSaveStatus('Save failed', true); }
}

// The DM is asked first, and still gets Undo on the notice (v384).
async function calConfirmDelete(id) {
  if (!await confirmDialog({ title: 'Delete this event?', confirmText: 'Delete', danger: true })) return;
  calDoDelete(id);
}

async function calDeleteEditingEvent() {
  const id = editingEventId;
  if (!id) return;
  if (!await confirmDialog({ title: 'Delete this event?', confirmText: 'Delete', danger: true })) return;
  calCloseEventModal();
  calDoDelete(id);
}

async function calDoDelete(id) {
  setSaveStatus('Deleting…');
  try {
    const res = await fetch(`/api/calendar/events/${id}`, {
      method: 'DELETE',
      headers: { 'X-Master-Password': masterPw },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) { setSaveStatus('Delete failed', true); return; }
    setSaveStatus('');
    await calRefreshEvents();
    if (typeof notifUndoToast === 'function') {
      notifUndoToast({ kind: 'info', title: 'Event deleted' }, json,
        { headers: { 'X-Master-Password': masterPw }, onUndone: calRefreshEvents });
    }
  } catch { setSaveStatus('Delete failed', true); }
}

async function calRefreshEvents() {
  try {
    const res = await fetch('/api/calendar/events?_=' + Date.now(), { headers: { 'X-Master-Password': masterPw } });
    if (res.ok) calEvents = await res.json();
    calRenderGrid();
    calRenderEventsList();
  } catch {}
}

// ── Event Media ───────────────────────────────────────────────────────────────
async function calAddMediaFiles(input) {
  const files = Array.from(input.files || []);
  input.value = '';
  for (const file of files) {
    if (calPendingMedia.length >= 12) { setSaveStatus('Max 12 attachments', true); break; }
    setSaveStatus('Uploading ' + file.name + '…');
    try {
      const dataUrl = await calFileToDataUrl(file);
      const res = await fetch('/api/calendar/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Master-Password': masterPw },
        body: JSON.stringify({ dataUrl }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.url) { setSaveStatus(json.error || ('Upload failed: ' + file.name), true); continue; }
      calPendingMedia.push(json);
      calRenderPendingMedia();
      setSaveStatus('');
    } catch { setSaveStatus('Upload failed: ' + file.name, true); }
  }
}

function calFileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

function calRenderPendingMedia() {
  const el = document.getElementById('cal-ev-media-list');
  if (!el) return;
  el.innerHTML = calPendingMedia.map((m, i) => {
    const preview = m.type === 'image'
      ? `<img src="${esc(m.thumb || m.url)}">`
      : `<span class="cal-media-chip-icon">${m.type === 'audio' ? '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-music"></use></svg>' : '<svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-camera"></use></svg>'}</span>`;
    return `<span class="cal-media-chip">${preview}<button type="button" onclick="calRemovePendingMedia(${i})"><svg class="lt-icon" aria-hidden="true" focusable="false"><use href="#i-close"></use></svg></button></span>`;
  }).join('');
}

function calRemovePendingMedia(i) {
  calPendingMedia.splice(i, 1);
  calRenderPendingMedia();
}

// ── Init ──────────────────────────────────────────────────────────────────────
// Backdrop clicks and Escape both run through the guard, so a half-written
// event is never thrown away by a stray click outside the box.
window.addEventListener('DOMContentLoaded', () => {
  if (!window.guardModal) return;
  guardModal('cal-event-modal', calCloseEventModal);
  guardModal('cal-jump-modal',  calCloseJumpModal);
  guardModal('weather-modal',   weatherCloseModal);
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    calCloseEventModal();
    calCloseJumpModal();
  }
  if (e.key === 'Enter' && document.getElementById('gate').style.display !== 'none') authenticate();
});
