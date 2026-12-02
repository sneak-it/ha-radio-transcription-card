// Radio transcriptions card: recent transmissions from the app sensor's history,
// newest first. Recordings play through links Home Assistant signs on demand, so
// they stay behind its login.

const STYLE = `
  ha-card { height: 100%; overflow: hidden; container-type: inline-size; }
  header { display: flex; align-items: center; gap: 12px; padding: 16px 16px 12px; }
  .badge {
    display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 50%;
    color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 18%, transparent);
  }
  h2 { margin: 0; font-size: 16px; font-weight: 500; line-height: 1.3; }
  .count { margin: 0; font-size: 13px; color: var(--secondary-text-color); }
  .freq {
    margin-left: auto; padding: 3px 10px; border: 1px solid var(--divider-color); border-radius: 999px;
    font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; white-space: nowrap;
  }
  .freq[hidden] { display: none; }
  ol {
    list-style: none; margin: 0; padding: 0 8px 8px; max-height: 420px; overflow-y: auto;
    scrollbar-width: thin; border-top: 1px solid var(--divider-color);
  }
  li.row {
    display: grid; grid-template-columns: 4.6em 1fr 32px; column-gap: 12px; align-items: start;
    padding: 10px 8px;
  }
  li.row + li.row { box-shadow: 0 -1px 0 var(--divider-color); }
  li.row button { grid-column: 3; grid-row: 1; }
  @container (max-width: 420px) {
    li.row { grid-template-columns: 1fr 32px; }
    li.row time { grid-row: 1; }
    li.row p.text { grid-column: 1; grid-row: 2; }
    li.row button { grid-column: 2; grid-row: 1 / 3; }
    li.row .player { grid-column: 1 / 3; }
  }
  li.row.active {
    border-radius: 10px; box-shadow: none; background: color-mix(in srgb, var(--primary-color) 9%, transparent);
  }
  li.row.active + li.row { box-shadow: none; }
  li.row.new { animation: arrive 2.4s ease-out; }
  @keyframes arrive { from { background: color-mix(in srgb, var(--primary-color) 22%, transparent); } }
  @media (prefers-reduced-motion: reduce) { li.row.new { animation: none; } }
  time {
    padding-top: 2px; font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums;
  }
  li.active time { color: var(--primary-color); }
  p.text { margin: 0; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
  li.day, li.empty { padding: 12px 8px 4px; font-size: 13px; color: var(--secondary-text-color); }
  li.empty { padding: 24px 8px 16px; text-align: center; }
  button {
    display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: none;
    border-radius: 50%; cursor: pointer; color: var(--primary-color); --mdc-icon-size: 20px;
    background: color-mix(in srgb, var(--primary-color) 14%, transparent);
  }
  button:hover { background: color-mix(in srgb, var(--primary-color) 24%, transparent); }
  button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  li.playing button { color: var(--text-primary-color, #fff); background: var(--primary-color); }
  .player { display: none; grid-column: 2 / 4; align-items: center; gap: 10px; margin-top: 6px; }
  li.active .player { display: flex; }
  .player input { flex: 1; min-width: 0; height: 16px; margin: 0; background: none; -webkit-appearance: none; appearance: none; }
  .player input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: var(--track); }
  .player input::-moz-range-track { height: 4px; border-radius: 2px; background: var(--track); }
  .player input::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 12px; margin-top: -4px; border: none; border-radius: 50%; background: var(--primary-color); }
  .player input::-moz-range-thumb { width: 12px; height: 12px; border: none; border-radius: 50%; background: var(--primary-color); }
  .player input:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 4px; }
  .player { --track: linear-gradient(var(--primary-color), var(--primary-color)) 0 / var(--played, 0%) 100% no-repeat, var(--divider-color); }
  .clock { font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
`;

const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "-:--");
const key = (e) => `${e.timestamp}\n${e.audio_url}\n${e.text}`;

class RadioTranscriptionsCard extends HTMLElement {
  _transmissions = new Map();
  // The reconnect already dropped the subscription. Before library 9.8, unsubscribing
  // it would send its id, which the new connection has reused.
  _onReady = () => {
    this._unsub = undefined;
    this._subscribe();
  };

  static getConfigForm() {
    const labels = { title: "Title", hours_to_show: "Time period", max_transmissions: "Maximum transmissions", show_frequency: "Show frequency" };
    const helpers = {
      hours_to_show: "Hours back to show. The recorder decides how far back history goes (10 days by default).",
      max_transmissions: "Leave empty for no maximum.",
    };
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { filter: { domain: "sensor", integration: "mqtt" } } } },
        { name: "title", selector: { text: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "hours_to_show", default: 24, selector: { number: { min: 1, step: 1, mode: "box", unit_of_measurement: "hours" } } },
            { name: "max_transmissions", selector: { number: { min: 1, step: 1, mode: "box" } } },
          ],
        },
        { name: "show_frequency", default: true, selector: { boolean: {} } },
      ],
      computeLabel: (s) => labels[s.name],
      computeHelper: (s) => helpers[s.name],
    };
  }

  static getStubConfig(hass) {
    const ours = Object.values(hass.entities || {})
      .filter((e) => e.entity_id.startsWith("sensor.") && hass.devices?.[e.device_id]?.manufacturer === "RTL-FM Transcriber")
      .map((e) => e.entity_id);
    return { entity: ours.find((id) => id.endsWith("_radio_transcription")) || ours[0] || "" };
  }

  setConfig(config) {
    // The editor clears a field to undefined, null or "".
    const set = (v) => v !== undefined && v !== null && v !== "";
    const { entity, title, hours_to_show: hours, max_transmissions: max, show_frequency: freq } = config;
    if (typeof entity !== "string" || !entity) throw new Error("Set entity to the app's Radio Transcription sensor.");
    if (set(title) && typeof title !== "string") throw new Error("title must be text.");
    if (set(hours) && !(Number.isFinite(hours) && hours > 0)) throw new Error("hours_to_show must be a number greater than 0.");
    if (set(max) && !(Number.isInteger(max) && max >= 1)) throw new Error("max_transmissions must be a whole number of 1 or more.");
    if (set(freq) && typeof freq !== "boolean") throw new Error("show_frequency must be true or false.");
    const prev = this._config;
    this._config = {
      entity,
      title: title || "Radio transcriptions",
      hours_to_show: set(hours) ? hours : 24,
      max_transmissions: set(max) ? max : undefined,
      show_frequency: freq ?? true,
    };
    if (prev && (prev.entity !== entity || prev.hours_to_show !== this._config.hours_to_show)) {
      this._transmissions.clear();
      this._loaded = false;
      this._subscribe();
    }
    this._render();
  }

  getCardSize() {
    return 6;
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._unsub) this._subscribe();
    if (!this._feed) this._render();
    else if (hass.locale !== old.locale || hass.config?.time_zone !== old.config?.time_zone) {
      this._localize();
      for (const row of this._rows.values()) {
        const time = row.querySelector("time");
        time.textContent = this._time.format(new Date(time.dateTime));
      }
      this._render();
    }
  }

  connectedCallback() {
    clearInterval(this._timer);
    // Ages entries out of the window when nothing new arrives.
    this._timer = setInterval(() => this._render(), 60000);
    this._subscribe();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    this._audio?.pause();
    this._unsubscribe();
    this._conn?.removeEventListener("ready", this._onReady);
    this._conn = undefined;
  }

  _subscribe() {
    if (!this._hass || !this._config || !this.isConnected) return;
    this._unsubscribe();
    // Before library 9.9, changing listeners while "ready" fires skips the next listener.
    if (this._conn !== this._hass.connection) {
      this._conn?.removeEventListener("ready", this._onReady);
      this._conn = this._hass.connection;
      this._conn.addEventListener("ready", this._onReady);
    }
    this._loadError = false;
    const { entity, hours_to_show } = this._config;
    const unsub = this._conn.subscribeMessage((msg) => this._onHistory(msg), {
      type: "history/stream",
      entity_ids: [entity],
      start_time: new Date(Date.now() - hours_to_show * 3600000).toISOString(),
      include_start_time_state: false,
      // Otherwise a transmission repeating the previous text, an attribute-only change, is dropped.
      significant_changes_only: false,
      minimal_response: false,
      no_attributes: false,
    }, { resubscribe: false }); // A reconnect fires "ready", which subscribes from a fresh start_time.
    this._unsub = unsub;
    unsub.catch(() => {
      if (this._unsub !== unsub) return;
      this._loadError = true;
      this._render();
    });
  }

  _unsubscribe() {
    this._unsub?.then((stop) => stop()).catch(() => {});
    this._unsub = undefined;
  }

  _onHistory(msg) {
    this._loaded = true;
    // History batches carry start_time; live changes don't, and only those are highlighted.
    const isNew = !("start_time" in msg);
    for (const { a } of msg.states?.[this._config.entity] || []) {
      if (!Number.isFinite(Date.parse(a?.timestamp))) continue;
      const k = key(a);
      if (!this._transmissions.has(k)) this._transmissions.set(k, { e: a, isNew });
    }
    this._render();
  }

  _build() {
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${STYLE}</style>
      <ha-card>
        <header>
          <div class="badge"><ha-icon icon="mdi:radio-handheld"></ha-icon></div>
          <div><h2></h2><p class="count"></p></div>
          <span class="freq"></span>
        </header>
        <ol></ol>
      </ha-card>`;
    [this._title, this._count, this._freq, this._feed] = ["h2", "p.count", ".freq", "ol"].map((s) => root.querySelector(s));
    this._rows = new Map();
    this._localize();
    this._audio = new Audio();
    for (const ev of ["play", "pause", "ended", "timeupdate", "durationchange", "error"]) {
      this._audio.addEventListener(ev, () => this._sync());
    }
  }

  // Applies the profile's language, time format, date format and time zone the way the frontend does.
  _localize() {
    const { language = "en", time_format, date_format, time_zone } = this._hass.locale || {};
    const timeZone = time_zone === "local" ? Intl.DateTimeFormat().resolvedOptions().timeZone : this._hass.config?.time_zone;
    const h12 = time_format === "12" || (time_format !== "24"
      && new Date(2023, 0, 1, 22).toLocaleString(time_format === "system" ? undefined : language).includes("10"));
    this._time = new Intl.DateTimeFormat(language, { timeZone, hour: h12 ? "numeric" : "2-digit", minute: "2-digit", second: "2-digit", hourCycle: h12 ? "h12" : "h23" });
    this._date = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    const dateLocale = date_format === "system" ? undefined : language;
    const day = new Intl.DateTimeFormat(dateLocale, { timeZone, weekday: "long", year: "numeric", month: "numeric", day: "numeric" });
    const order = { DMY: ["day", "month", "year"], MDY: ["month", "day", "year"], YMD: ["year", "month", "day"] }[date_format];
    // Keeps the language's separators and puts day, month and year in the chosen order.
    this._day = (ts) => {
      const parts = day.formatToParts(ts), values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      let i = 0;
      return parts.map((p) => (order && ["day", "month", "year"].includes(p.type) ? values[order[i++]] : p.value)).join("");
    };
    const yesterday = new Intl.RelativeTimeFormat(dateLocale, { numeric: "auto" }).format(-1, "day");
    this._yesterday = yesterday[0].toUpperCase() + yesterday.slice(1);
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._feed) this._build();
    const { entity, title, hours_to_show, max_transmissions, show_frequency } = this._config;
    const cutoff = Date.now() - hours_to_show * 3600000;
    for (const [k, t] of this._transmissions) if (!(Date.parse(t.e.timestamp) > cutoff)) this._transmissions.delete(k);
    const recent = [...this._transmissions.values()].sort((x, y) => Date.parse(y.e.timestamp) - Date.parse(x.e.timestamp));
    const shown = max_transmissions ? recent.slice(0, max_transmissions) : recent;
    const period = hours_to_show === 1 ? "the last hour" : `the last ${hours_to_show} hours`;
    const n = recent.length;
    this._title.textContent = title;
    if (!this._loaded) this._count.textContent = "";
    else if (shown.length < n) this._count.textContent = `${shown.length} of ${n} transmissions in ${period}`;
    else this._count.textContent = `${n} transmission${n === 1 ? "" : "s"} in ${period}`;
    const freq = recent[0]?.e.frequency;
    this._freq.textContent = `${freq} MHz`;
    this._freq.hidden = !show_frequency || !freq;

    const today = this._date.format(Date.now());
    // Date-only strings parse as UTC midnight, so this is exactly one calendar day back, DST or not.
    const yesterday = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
    const rows = new Map();
    const nodes = [];
    if (!this._hass.states[entity]) nodes.push(this._note("empty", `${entity} not found. Choose the app's Radio Transcription sensor.`));
    else if (this._loadError) nodes.push(this._note("empty", `Couldn't load history for ${entity}.`));
    else if (!this._loaded) nodes.push(this._note("empty", "Loading transmissions…"));
    else {
      let lastDay = today;
      for (const { e, isNew } of shown) {
        const ts = Date.parse(e.timestamp), d = this._date.format(ts);
        if (d !== lastDay) nodes.push(this._note("day", d === yesterday ? this._yesterday : this._day(ts)));
        lastDay = d;
        const k = key(e);
        const row = this._rows.get(k) || this._row(e, isNew);
        rows.set(k, row);
        nodes.push(row);
      }
      if (!recent.length) nodes.push(this._note("empty", `No transmissions in ${period}.`));
    }
    this._rows = rows;
    // A row past the maximum or out of the window takes its player controls with it.
    if (this._active && ![...rows.values()].includes(this._active)) {
      this._audio.pause();
      this._active.classList.remove("active", "playing");
      this._active = undefined;
    }
    // One call, so a playing row is moved rather than removed and keeps playing.
    this._feed.replaceChildren(...nodes);
  }

  _note(cls, text) {
    const li = document.createElement("li");
    li.className = cls;
    li.textContent = text;
    return li;
  }

  _row(e, isNew) {
    const li = document.createElement("li");
    li.className = isNew ? "row new" : "row";
    const time = document.createElement("time");
    time.dateTime = e.timestamp;
    time.textContent = this._time.format(new Date(e.timestamp));
    const text = document.createElement("p");
    text.className = "text";
    text.textContent = e.text || "(no text)";
    li.append(time, text);
    if (!String(e.audio_url).startsWith("media-source://")) return li;

    const button = document.createElement("button");
    button.setAttribute("aria-label", `Play the ${time.textContent} recording`);
    button.innerHTML = '<ha-icon icon="mdi:play"></ha-icon>';
    button.addEventListener("click", () => this._toggle(li, e.audio_url));
    const player = document.createElement("div");
    player.className = "player";
    player.innerHTML = '<input type="range" min="0" step="any" value="0" aria-label="Seek"><span class="clock"></span>';
    player.querySelector("input").addEventListener("input", (ev) => {
      if (this._active === li) this._audio.currentTime = ev.target.value;
    });
    li.append(button, player);
    return li;
  }

  async _toggle(li, id) {
    const audio = this._audio;
    if (this._active === li && audio.src && !audio.error) {
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    audio.pause();
    this._active?.classList.remove("active", "playing");
    this._active = li;
    li.classList.add("active");
    li.querySelector(".clock").textContent = "Loading";
    try {
      // Signed when played: links expire, and a Home Assistant restart voids them.
      const { url } = await this._hass.callWS({ type: "media_source/resolve_media", media_content_id: id });
      if (this._active !== li) return;
      audio.src = url;
      await audio.play();
    } catch {
      if (this._active === li) li.querySelector(".clock").textContent = "Couldn't load this recording";
    }
  }

  _sync() {
    const li = this._active;
    if (!li) return;
    const audio = this._audio;
    const playing = !audio.paused && !audio.ended;
    li.classList.toggle("playing", playing);
    li.querySelector("button ha-icon").setAttribute("icon", playing ? "mdi:pause" : "mdi:play");
    li.querySelector("button").setAttribute("aria-label", `${playing ? "Pause" : "Play"} the ${li.querySelector("time").textContent} recording`);
    const seek = li.querySelector("input");
    seek.max = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.value = audio.currentTime;
    seek.parentElement.style.setProperty("--played", `${(100 * audio.currentTime) / (audio.duration || 1)}%`);
    li.querySelector(".clock").textContent = audio.error
      ? "Couldn't load this recording"
      : `${clock(audio.currentTime)} / ${clock(audio.duration)}`;
  }
}

if (!customElements.get("radio-transcriptions-card")) {
  customElements.define("radio-transcriptions-card", RadioTranscriptionsCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "radio-transcriptions-card",
    name: "Radio transcriptions",
    description: "Transcribed radio transmissions from RTL-FM Transcriber, with playback.",
    preview: true,
    documentationURL: "https://github.com/sneak-it/ha-radio-transcription-card",
  });
}
