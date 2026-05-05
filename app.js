const TIMEZONE_GROUPS = window.TIMEZONE_GROUPS || [];

const DEFAULT_WORLD_CLOCK_IDS = [
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Sao_Paulo",
];

const DEFAULT_SCHEDULE_ZONE_IDS = [
  "Asia/Singapore",
  "America/New_York",
];

const SLOT_MINUTES = 30;
const SLOT_MS = SLOT_MINUTES * 60 * 1000;
const MAX_ZONES = 6;

const state = {
  selectedDate: todayIso(),
  workStart: "09:00",
  workEnd: "18:00",
  restStart: "23:00",
  restEnd: "07:00",
  worldClockIds: [...DEFAULT_WORLD_CLOCK_IDS],
  scheduleZoneIds: [...DEFAULT_SCHEDULE_ZONE_IDS],
  selections: [],
  draftSelection: null,
  lastAutoFocusKey: "",
  editingZoneId: "",
  pendingSelectionStartUtc: null,
};

const refs = {
  datePicker: document.querySelector("#date-picker"),
  dateLabel: document.querySelector("#date-label"),
  prevDay: document.querySelector("#prev-day"),
  nextDay: document.querySelector("#next-day"),
  addTimezoneTrigger: document.querySelector("#add-timezone-trigger"),
  addTimezone: document.querySelector("#timezone-select"),
  confirmSelection: document.querySelector("#confirm-selection"),
  workStart: document.querySelector("#work-start"),
  workEnd: document.querySelector("#work-end"),
  restStart: document.querySelector("#rest-start"),
  restEnd: document.querySelector("#rest-end"),
  worldClocks: document.querySelector("#world-clocks"),
  statusBanner: document.querySelector("#status-banner"),
  scrollThumb: document.querySelector("#scroll-thumb"),
  dayGrid: document.querySelector("#day-grid"),
  dayGridShell: document.querySelector("#day-grid-shell"),
  selectionStatus: document.querySelector("#selection-status"),
  selectionChips: document.querySelector("#selection-chips"),
  outputBox: document.querySelector("#output-box"),
  copyOutput: document.querySelector("#copy-output"),
  copyFeedback: document.querySelector("#copy-feedback"),
  clearSelections: document.querySelector("#clear-selections"),
};

function init() {
  populateGroupedSelect(refs.addTimezone, "Add a timezone");
  populateTimeSelect(refs.workStart);
  populateTimeSelect(refs.workEnd);
  populateTimeSelect(refs.restStart);
  populateTimeSelect(refs.restEnd);
  bindEvents();
  refs.datePicker.value = state.selectedDate;
  refs.workStart.value = state.workStart;
  refs.workEnd.value = state.workEnd;
  refs.restStart.value = state.restStart;
  refs.restEnd.value = state.restEnd;
  render();
}

function bindEvents() {
  refs.datePicker.addEventListener("change", (event) => {
    state.selectedDate = event.target.value;
    render();
  });

  refs.prevDay.addEventListener("click", () => {
    state.selectedDate = isoDate(addDays(new Date(`${state.selectedDate}T12:00:00`), -1));
    refs.datePicker.value = state.selectedDate;
    render();
  });

  refs.nextDay.addEventListener("click", () => {
    state.selectedDate = isoDate(addDays(new Date(`${state.selectedDate}T12:00:00`), 1));
    refs.datePicker.value = state.selectedDate;
    render();
  });

  refs.addTimezoneTrigger.addEventListener("click", () => {
    refs.addTimezone.hidden = false;
    refs.addTimezoneTrigger.hidden = true;
    try {
      refs.addTimezone.showPicker();
    } catch {
      refs.addTimezone.focus();
    }
  });

  refs.addTimezone.addEventListener("change", (event) => {
    addScheduleZone(event.target.value);
    event.target.value = "";
    refs.addTimezone.hidden = true;
    refs.addTimezoneTrigger.hidden = false;
  });

  refs.addTimezone.addEventListener("blur", () => {
    if (!refs.addTimezone.value) {
      refs.addTimezone.hidden = true;
      refs.addTimezoneTrigger.hidden = false;
    }
  });

  refs.confirmSelection.addEventListener("click", confirmDraftSelection);

  [refs.workStart, refs.workEnd, refs.restStart, refs.restEnd].forEach((input) => {
    input.addEventListener("change", () => {
      state.workStart = refs.workStart.value;
      state.workEnd = refs.workEnd.value;
      state.restStart = refs.restStart.value;
      state.restEnd = refs.restEnd.value;
      render();
    });
  });

  refs.dayGridShell.addEventListener("scroll", syncScrollIndicator);
  refs.copyOutput.addEventListener("click", copyOutput);
  refs.clearSelections.addEventListener("click", clearAllSelections);
}

function render() {
  refs.datePicker.value = state.selectedDate;
  refs.dateLabel.textContent = formatFriendlyDate(state.selectedDate);
  renderWorldClocks();
  renderDayGrid();
  renderOutput();
  renderBanner();
}

function renderWorldClocks() {
  refs.worldClocks.innerHTML = getWorldClockZones()
    .map((zone, index) => {
      const localTime = formatDateTime(Date.now(), zone.id, {
        hour: "2-digit",
        minute: "2-digit",
      });
      const dayLabel = formatDateTime(Date.now(), zone.id, {
        weekday: "short",
        day: "2-digit",
        month: "short",
      });
      return `
        <article class="clock-card">
          <div class="world-clock-body">
            <strong class="clock-time">${localTime}</strong>
            <span class="clock-meta">${dayLabel} · ${zone.code}</span>
            <select class="world-clock-select" data-world-clock-index="${index}">
              ${buildGroupedOptions(zone.id)}
            </select>
          </div>
        </article>
      `;
    })
    .join("");

  refs.worldClocks.querySelectorAll(".world-clock-select").forEach((select) => {
    select.addEventListener("change", (event) => {
      updateWorldClockZone(Number(event.target.dataset.worldClockIndex), event.target.value);
    });
  });
}

function renderDayGrid() {
  const zones = getScheduleZones();
  const rows = buildDayRows();
  refs.dayGrid.style.setProperty("--zone-count", String(zones.length));
  refs.dayGrid.innerHTML = `
    <div class="day-grid-header">
      <div class="header-corner">Time</div>
      ${zones
        .map((zone) => {
          const label = formatDateTime(dateAtZoneMidday(state.selectedDate, zone.id), zone.id, {
            weekday: "short",
            day: "2-digit",
            month: "short",
          });
          return `
            <div class="time-column-header">
              <div class="time-column-head">
                <div class="time-column-body">
                  ${
                    state.editingZoneId === zone.id
                      ? `<select class="column-zone-select" data-zone-select="${zone.id}">${buildGroupedOptions(zone.id)}</select>`
                      : `<button type="button" class="column-zone-trigger" data-edit-zone="${zone.id}"><strong>${zone.label}</strong><span>${label} · ${zone.code}</span></button>`
                  }
                </div>
                <button
                  type="button"
                  class="timezone-remove"
                  data-remove-zone="${zone.id}"
                  aria-label="Remove ${zone.label}"
                  ${zones.length <= 1 ? "hidden" : ""}
                >
                  ✕
                </button>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
    <div class="day-grid-body">
      ${rows
        .map((row) => {
          const timeLabel = row.minutes % 60 === 0 ? row.anchorLabel : "";
          const cells = zones.map((zone) => renderSlotCell(zone, row)).join("");
          return `<div class="time-label">${timeLabel}</div>${cells}`;
        })
        .join("")}
    </div>
  `;

  refs.dayGrid.querySelectorAll(".slot-cell").forEach((button) => {
    button.addEventListener("click", () => selectSlot(Number(button.dataset.utc)));
  });

  refs.dayGrid.querySelectorAll("[data-remove-zone]").forEach((button) => {
    button.addEventListener("click", () => {
      removeScheduleZone(button.dataset.removeZone);
    });
  });

  refs.dayGrid.querySelectorAll("[data-edit-zone]").forEach((button) => {
    button.addEventListener("click", () => {
      state.editingZoneId = button.dataset.editZone;
      renderDayGrid();
    });
  });

  refs.dayGrid.querySelectorAll("[data-zone-select]").forEach((select) => {
    select.addEventListener("change", (event) => {
      updateScheduleZone(event.target.dataset.zoneSelect, event.target.value);
    });
    select.addEventListener("blur", () => {
      state.editingZoneId = "";
      renderDayGrid();
    });
    requestAnimationFrame(() => {
      if (state.editingZoneId === select.dataset.zoneSelect) {
        select.focus();
      }
    });
  });

  const autoFocusKey = JSON.stringify({
    date: state.selectedDate,
    zoneIds: zones.map((zone) => zone.id),
    schedule: [state.workStart, state.workEnd, state.restStart, state.restEnd],
  });

  requestAnimationFrame(() => {
    if (state.lastAutoFocusKey !== autoFocusKey) {
      autoScrollToBestRow(rows);
      state.lastAutoFocusKey = autoFocusKey;
    }
    syncScrollIndicator();
  });
}

function renderSlotCell(zone, row) {
  const selectionActive = getActiveSelections().some((selection) => row.utcMs >= selection.startUtc && row.utcMs < selection.endUtc);
  const pendingActive = state.pendingSelectionStartUtc === row.utcMs;
  const localTime = formatDateTime(row.utcMs, zone.id, { hour: "2-digit", minute: "2-digit" });
  const tooltip = `${zone.label}: ${localTime} · UTC ${formatDateTime(row.utcMs, "UTC", {
    hour: "2-digit",
    minute: "2-digit",
  })} · ${row.reason}`;
  return `
    <button
      type="button"
      class="slot-cell ${row.status} ${selectionActive || pendingActive ? "selected" : ""}"
      data-utc="${row.utcMs}"
      title="${tooltip}"
      aria-label="${tooltip}"
    >
      <span class="slot-time">${localTime}</span>
      <span class="slot-status">${row.statusLabel}</span>
    </button>
  `;
}

function renderOutput() {
  refs.selectionStatus.textContent = buildSelectionStatus();
  refs.selectionChips.innerHTML = [
    ...state.selections.map((selection, index) => renderSelectionChip(selection, index)),
    state.draftSelection ? renderDraftSelectionChip(state.draftSelection) : "",
  ]
    .filter(Boolean)
    .join("");
  refs.selectionChips.querySelectorAll("[data-remove-selection]").forEach((button) => {
    button.addEventListener("click", () => removeSelection(Number(button.dataset.removeSelection)));
  });
  refs.confirmSelection.classList.toggle("hidden", !state.draftSelection);
  refs.outputBox.value = buildOutputText();
}

function buildOutputText() {
  if (!state.selections.length) {
    return "";
  }

  const zones = getScheduleZones();
  return state.selections
    .map((selection) => `- ${formatSelectionLine(selection, zones)}`)
    .join("\n");
}

function buildSelectionStatus() {
  if (state.draftSelection) {
    return "Draft slot ready. Use the tick button to confirm it, or click a new start time.";
  }
  if (state.pendingSelectionStartUtc !== null) {
    return "Start time selected. Click another slot to set the end time.";
  }
  if (state.selections.length) {
    return "Confirmed timeslots appear below. You can select another slot or remove one from the list.";
  }
  return "Click a start slot, then an end slot, to build a confirmed meeting option.";
}

function renderSelectionChip(selection, index) {
  const label = `${formatDateTime(selection.startUtc, "Asia/Singapore", {
    day: "2-digit",
    month: "short",
  })} ${formatDateTime(selection.startUtc, "Asia/Singapore", {
    hour: "2-digit",
    minute: "2-digit",
  })}-${formatDateTime(selection.endUtc, "Asia/Singapore", {
    hour: "2-digit",
    minute: "2-digit",
  })} SGT · ${formatDuration(selection.startUtc, selection.endUtc)}`;
  return `
    <span class="selection-chip">
      <span>${label}</span>
      <button type="button" class="selection-chip-remove" data-remove-selection="${index}" aria-label="Remove timeslot">x</button>
    </span>
  `;
}

function renderDraftSelectionChip(selection) {
  const label = `${formatDateTime(selection.startUtc, "Asia/Singapore", {
    day: "2-digit",
    month: "short",
  })} ${formatDateTime(selection.startUtc, "Asia/Singapore", {
    hour: "2-digit",
    minute: "2-digit",
  })}-${formatDateTime(selection.endUtc, "Asia/Singapore", {
    hour: "2-digit",
    minute: "2-digit",
  })} SGT · ${formatDuration(selection.startUtc, selection.endUtc)}`;
  return `<span class="selection-chip selection-chip-draft"><span>Draft: ${label}</span></span>`;
}

function renderBanner() {
  const rows = buildDayRows();
  const hasOpen = rows.some((row) => row.status === "available");
  if (getScheduleZones().length >= MAX_ZONES) {
    refs.statusBanner.textContent = `Maximum of ${MAX_ZONES} timezones reached.`;
    refs.statusBanner.classList.remove("hidden");
    return;
  }
  if (!hasOpen) {
    refs.statusBanner.textContent = "No shared availability found. Adjust the work or rest window, or check another day.";
    refs.statusBanner.classList.remove("hidden");
    return;
  }
  refs.statusBanner.classList.add("hidden");
}

function buildDayRows() {
  const rows = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += SLOT_MINUTES) {
    const utcMs = localTimeInZoneToUtc(state.selectedDate, minutes, "Asia/Singapore");
    rows.push({
      utcMs,
      minutes,
      anchorLabel: formatMinutes(minutes),
      ...evaluateAvailability(utcMs),
    });
  }
  return rows;
}

function evaluateAvailability(utcMs) {
  let hasWeekend = false;
  let hasBlocked = false;
  let hasPartial = false;
  const reasons = [];
  getScheduleZones().forEach((zone) => {
    const localMinutes = localMinutesInZone(utcMs, zone.id);
    if (isWeekendInZone(utcMs, zone.id)) {
      hasWeekend = true;
      reasons.push(`${zone.label} is on the weekend`);
      return;
    }
    if (isInWindow(localMinutes, state.restStart, state.restEnd)) {
      hasBlocked = true;
      reasons.push(`${zone.label} is in rest hours`);
      return;
    }
    if (!isInWindow(localMinutes, state.workStart, state.workEnd)) {
      hasPartial = true;
      reasons.push(`${zone.label} is outside the shared work window`);
    }
  });

  if (hasWeekend) {
    return { status: "weekend", statusLabel: "Weekend", reason: reasons.join("; ") };
  }
  if (hasBlocked) {
    return { status: "blocked", statusLabel: "Rest", reason: reasons.join("; ") };
  }
  if (hasPartial) {
    return { status: "partial", statusLabel: "Partial", reason: reasons.join("; ") };
  }
  return { status: "available", statusLabel: "Open", reason: "All selected timezones are within the shared work window" };
}

function selectSlot(clickedUtc) {
  if (state.draftSelection) {
    resetDraftSelection();
    state.pendingSelectionStartUtc = clickedUtc;
  } else if (state.pendingSelectionStartUtc === null) {
    state.pendingSelectionStartUtc = clickedUtc;
  } else {
    const startUtc = Math.min(state.pendingSelectionStartUtc, clickedUtc);
    const endUtc = Math.max(state.pendingSelectionStartUtc, clickedUtc) + SLOT_MS;
    state.draftSelection = { startUtc, endUtc };
    state.pendingSelectionStartUtc = null;
  }

  renderOutput();
  renderDayGrid();
}

function confirmDraftSelection() {
  if (!state.draftSelection) {
    return;
  }
  if (!state.selections.some((selection) => selection.startUtc === state.draftSelection.startUtc && selection.endUtc === state.draftSelection.endUtc)) {
    state.selections = [...state.selections, state.draftSelection];
  }
  state.draftSelection = null;
  state.pendingSelectionStartUtc = null;
  renderOutput();
  renderDayGrid();
}

function resetDraftSelection() {
  state.draftSelection = null;
  state.pendingSelectionStartUtc = null;
  renderOutput();
  renderDayGrid();
}

function removeSelection(index) {
  state.selections = state.selections.filter((_, selectionIndex) => selectionIndex !== index);
  renderOutput();
  renderDayGrid();
}

function clearAllSelections() {
  state.selections = [];
  state.draftSelection = null;
  state.pendingSelectionStartUtc = null;
  renderOutput();
  renderDayGrid();
}

function addScheduleZone(timeZoneId) {
  if (!timeZoneId || state.scheduleZoneIds.includes(timeZoneId) || state.scheduleZoneIds.length >= MAX_ZONES) {
    renderBanner();
    return;
  }
  state.scheduleZoneIds.push(timeZoneId);
  state.editingZoneId = "";
  render();
}

function removeScheduleZone(timeZoneId) {
  state.scheduleZoneIds = state.scheduleZoneIds.filter((zoneId) => zoneId !== timeZoneId);
  if (!state.scheduleZoneIds.length) {
    state.scheduleZoneIds = [DEFAULT_SCHEDULE_ZONE_IDS[0]];
  }
  state.selections = [];
  state.draftSelection = null;
  state.pendingSelectionStartUtc = null;
  state.editingZoneId = "";
  render();
}

function updateWorldClockZone(index, nextId) {
  if (!nextId) {
    return;
  }
  const nextIds = [...state.worldClockIds];
  const duplicateIndex = nextIds.findIndex((zoneId, zoneIndex) => zoneId === nextId && zoneIndex !== index);
  if (duplicateIndex >= 0) {
    nextIds[duplicateIndex] = nextIds[index];
  }
  nextIds[index] = nextId;
  state.worldClockIds = nextIds;
  renderWorldClocks();
}

function updateScheduleZone(currentId, nextId) {
  if (!nextId || currentId === nextId || state.scheduleZoneIds.includes(nextId)) {
    state.editingZoneId = "";
    renderDayGrid();
    return;
  }

  const zoneIndex = state.scheduleZoneIds.indexOf(currentId);
  if (zoneIndex >= 0) {
    state.scheduleZoneIds[zoneIndex] = nextId;
  }

  state.selections = [];
  state.draftSelection = null;
  state.pendingSelectionStartUtc = null;
  state.editingZoneId = "";
  render();
}

function getWorldClockZones() {
  return state.worldClockIds.map(resolveZone).filter(Boolean);
}

function getScheduleZones() {
  return state.scheduleZoneIds.map(resolveZone).filter(Boolean);
}

function resolveZone(timeZoneId) {
  return TIMEZONE_GROUPS.flatMap((group) => group.zones).find((zone) => zone.id === timeZoneId) || null;
}

function populateGroupedSelect(select, placeholder) {
  select.innerHTML = [
    `<option value="">${placeholder}</option>`,
    ...TIMEZONE_GROUPS.map((group) => `
      <optgroup label="${group.continent}">
        ${group.zones.map((zone) => `<option value="${zone.id}">${zone.label}</option>`).join("")}
      </optgroup>
    `),
  ].join("");
}

function buildGroupedOptions(selectedId) {
  return TIMEZONE_GROUPS.map((group) => `
    <optgroup label="${group.continent}">
      ${group.zones
        .map((zone) => `<option value="${zone.id}" ${zone.id === selectedId ? "selected" : ""}>${zone.label}</option>`)
        .join("")}
    </optgroup>
  `).join("");
}

function populateTimeSelect(select) {
  const options = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += SLOT_MINUTES) {
    const value = formatMinutes(minutes);
    options.push(`<option value="${value}">${formatDisplayTime(minutes)}</option>`);
  }
  select.innerHTML = options.join("");
}

function getActiveSelections() {
  return state.draftSelection ? [...state.selections, state.draftSelection] : state.selections;
}

function autoScrollToBestRow(rows) {
  const bestIndex = rows.findIndex((row) => row.status === "available");
  const fallbackIndex = rows.findIndex((row) => row.status === "partial");
  const rowIndex = bestIndex >= 0 ? bestIndex : fallbackIndex >= 0 ? fallbackIndex : 0;
  const target = rowIndex * 36 - refs.dayGridShell.clientHeight * 0.28;
  refs.dayGridShell.scrollTop = Math.max(0, target);
}

function syncScrollIndicator() {
  const max = refs.dayGridShell.scrollHeight - refs.dayGridShell.clientHeight;
  const progress = max > 0 ? refs.dayGridShell.scrollTop / max : 0;
  const trackWidth = 140 - 32;
  refs.scrollThumb.style.transform = `translateX(${trackWidth * progress}px)`;
}

async function copyOutput() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(refs.outputBox.value);
      refs.copyFeedback.textContent = "Copied.";
    } else {
      refs.outputBox.select();
      refs.copyFeedback.textContent = "Clipboard API unavailable. Text selected for manual copy.";
    }
  } catch {
    refs.outputBox.select();
    refs.copyFeedback.textContent = "Clipboard copy failed. Text selected for manual copy.";
  }
}

function formatDateTime(utcMs, timeZone, options) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(new Date(utcMs));
}

function formatFriendlyDate(isoDateValue) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(`${isoDateValue}T12:00:00`));
}

function localMinutesInZone(utcMs, timeZone) {
  const parts = zonedParts(utcMs, timeZone);
  return Number(parts.hour) * 60 + Number(parts.minute);
}

function zonedParts(utcMs, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return Object.fromEntries(
    formatter
      .formatToParts(new Date(utcMs))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
}

function localTimeInZoneToUtc(isoDateValue, minutes, timeZone) {
  const [year, month, day] = isoDateValue.split("-").map(Number);
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute);
  const guessedLocal = zonedParts(guessUtc, timeZone);
  const guessedDateUtc = Date.UTC(
    Number(guessedLocal.year),
    Number(guessedLocal.month) - 1,
    Number(guessedLocal.day),
    Number(guessedLocal.hour),
    Number(guessedLocal.minute)
  );
  const desiredDateUtc = Date.UTC(year, month - 1, day, hour, minute);
  return guessUtc - (guessedDateUtc - desiredDateUtc);
}

function dateAtZoneMidday(isoDateValue, timeZone) {
  return localTimeInZoneToUtc(isoDateValue, 12 * 60, timeZone);
}

function isInWindow(localMinutes, startValue, endValue) {
  const start = minutesFromTime(startValue);
  const end = minutesFromTime(endValue);
  if (start === end) {
    return true;
  }
  if (start < end) {
    return localMinutes >= start && localMinutes < end;
  }
  return localMinutes >= start || localMinutes < end;
}

function minutesFromTime(value) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function formatMinutes(minutes) {
  const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
  const minute = String(minutes % 60).padStart(2, "0");
  return `${hour}:${minute}`;
}

function formatDisplayTime(minutes) {
  const hour24 = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, "0");
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

function formatSelectionLine(selection, zones) {
  return zones
    .map((zone, index) => {
      const datePrefix = formatSelectionDatePrefix(selection, zone.id, index === 0 ? null : zones[0].id);
      const start = formatDateTime(selection.startUtc, zone.id, {
        hour: "2-digit",
        minute: "2-digit",
      });
      const end = formatDateTime(selection.endUtc, zone.id, {
        hour: "2-digit",
        minute: "2-digit",
      });
      return `${datePrefix}${start}-${end} ${zone.code}`;
    })
    .join(" // ");
}

function formatSelectionDatePrefix(selection, zoneId, compareZoneId) {
  const zoneDate = formatZoneDateParts(selection.startUtc, zoneId);
  if (!compareZoneId) {
    return `${zoneDate.day} ${zoneDate.month} (${zoneDate.weekday}) `;
  }

  const compareDate = formatZoneDateParts(selection.startUtc, compareZoneId);
  if (zoneDate.key === compareDate.key) {
    return "";
  }
  return `${zoneDate.day} ${zoneDate.month} (${zoneDate.weekday}) `;
}

function formatZoneDateParts(utcMs, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(new Date(utcMs))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
  return {
    key: `${parts.day}-${parts.month}-${parts.weekday}`,
    day: parts.day,
    month: parts.month,
    weekday: normalizeWeekday(parts.weekday),
  };
}

function normalizeWeekday(value) {
  const mapping = {
    Mon: "Mon",
    Tue: "Tue",
    Wed: "Wed",
    Thu: "Thur",
    Fri: "Fri",
    Sat: "Sat",
    Sun: "Sun",
  };
  return mapping[value] || value;
}

function isWeekendInZone(utcMs, timeZone) {
  const day = localWeekdayInZone(utcMs, timeZone);
  const weekendDays = getWeekendDaysForZone(timeZone);
  return weekendDays.includes(day);
}

function localWeekdayInZone(utcMs, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  });
  const day = formatter.format(new Date(utcMs));
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[day];
}

function getWeekendDaysForZone(timeZone) {
  if (timeZone === "Asia/Dubai") {
    return [5, 6];
  }
  return [0, 6];
}

function formatDuration(startUtc, endUtc) {
  const totalMinutes = Math.round((endUtc - startUtc) / (60 * 1000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) {
    return `${minutes} min`;
  }
  if (!minutes) {
    return `${hours} hr`;
  }
  return `${hours} hr ${minutes} min`;
}

function todayIso() {
  return isoDate(new Date());
}

function isoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

init();
