// Radio transcriptions card: recent transmissions from the app sensor's history,
// newest first. Recordings play through links Home Assistant signs on demand, so
// they stay behind its login.

const STYLE = `
  ha-card {
    height: 100%; overflow: hidden; container-type: inline-size; display: flex; flex-direction: column;
  }
  header { display: flex; align-items: center; gap: 12px; padding: 16px 16px 12px; }
  .badge {
    display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 50%;
    color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 18%, transparent);
  }
  h2 { margin: 0; font-size: 16px; font-weight: 500; line-height: 1.3; }
  .count { display: flex; align-items: center; gap: 4px; margin: 0; font-size: 13px; color: var(--secondary-text-color); --mdc-icon-size: 16px; }
  .count span + ha-icon { margin-left: 8px; }
  .freq {
    margin-left: auto; padding: 3px 10px; border: 1px solid var(--divider-color); border-radius: 999px;
    font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; white-space: nowrap;
  }
  .freq[hidden], .count[hidden] { display: none; }
  ol {
    list-style: none; margin: 0; padding: 0 8px 8px; max-height: 420px; overflow-y: auto;
    scrollbar-width: thin; border-top: 1px solid var(--divider-color); overflow-anchor: none;
    display: grid; grid-template-columns: max-content 1fr 32px; column-gap: 12px;
  }
  :host([fit]) ol { max-height: none; }
  /* The list sizes the time column for every row; without subgrid, each row sizes its own. */
  li.row {
    grid-column: 1 / -1; display: grid; grid-template-columns: max-content 1fr 32px;
    grid-template-columns: subgrid; column-gap: 12px; align-items: start; padding: 10px 8px;
  }
  li.day, li.empty { grid-column: 1 / -1; }
  li.row + li.row { box-shadow: 0 -1px 0 var(--divider-color); }
  li.row button { grid-column: 3; grid-row: 1; }
  @container (max-width: 420px) {
    ol { grid-template-columns: 1fr 32px; }
    li.row { grid-template-columns: 1fr 32px; grid-template-columns: subgrid; }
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
    white-space: nowrap; padding-top: 2px; font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums;
  }
  li.active time { color: var(--primary-color); }
  p.text { margin: 0; font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
  li.day, li.empty { padding: 12px 8px 4px; font-size: 13px; color: var(--secondary-text-color); }
  li.empty { padding: 24px 8px 16px; text-align: center; }
  .spin { --mdc-icon-size: 32px; animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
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

// Home Assistant has no translation for this.
const FAILED = "Couldn't load this recording";
const clock = (s) =>
  Number.isFinite(s)
    ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
    : "-:--";
const key = (e) => `${e.timestamp}\n${e.audio_url}\n${e.text}`;

class RadioTranscriptionsCard extends HTMLElement {
  _transmissions = new Map();
  // The reconnect already dropped the subscription. Before library 9.8, unsubscribing
  // it would send its id, which the new connection has reused.
  _onReady = () => {
    this._unsub = this._stop = undefined;
    this._subscribe();
  };

  static getConfigForm() {
    const helpers = {
      hours_to_show:
        "Hours back to show. The recorder decides how far back history goes (10 days by default).",
      max_transmissions: "Leave empty for no maximum.",
    };
    return {
      schema: [
        {
          name: "entity",
          required: true,
          selector: { entity: { filter: { domain: "sensor", integration: "mqtt" } } },
        },
        { name: "title", selector: { text: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            {
              name: "hours_to_show",
              default: 24,
              selector: { number: { min: 1, step: 1, mode: "box" } },
            },
            { name: "max_transmissions", selector: { number: { min: 1, step: 1, mode: "box" } } },
          ],
        },
        { name: "show_frequency", default: true, selector: { boolean: {} } },
      ],
      // Home Assistant labels Entity, Title and Hours to show; it has no label for
      // Show frequency, so that one stays English.
      computeLabel: (s, localize) =>
        s.name === "max_transmissions"
          ? localize?.("ui.panel.lovelace.editor.card.generic.maximum")
          : undefined,
      computeHelper: (s) => helpers[s.name],
    };
  }

  static getStubConfig(hass) {
    const ours = Object.values(hass.entities || {})
      .filter(
        (e) =>
          e.entity_id.startsWith("sensor.") &&
          hass.devices?.[e.device_id]?.manufacturer === "RTL-FM Transcriber",
      )
      .map((e) => e.entity_id);
    return { entity: ours.find((id) => id.endsWith("_radio_transcription")) || ours[0] || "" };
  }

  setConfig(config) {
    // The editor clears a field to undefined, null or "".
    const set = (v) => v !== undefined && v !== null && v !== "";
    const {
      entity,
      title,
      hours_to_show: hours,
      max_transmissions: max,
      show_frequency: freq,
    } = config;
    if (typeof entity !== "string" || !entity)
      throw new Error("Set entity to the app's Radio Transcription sensor.");
    if (set(title) && typeof title !== "string") throw new Error("title must be text.");
    if (set(hours) && !(Number.isFinite(hours) && hours > 0))
      throw new Error("hours_to_show must be a number greater than 0.");
    if (set(max) && !(Number.isInteger(max) && max >= 1))
      throw new Error("max_transmissions must be a whole number of 1 or more.");
    if (set(freq) && typeof freq !== "boolean")
      throw new Error("show_frequency must be true or false.");
    const prev = this._config;
    this._config = {
      entity,
      title: title || "",
      hours_to_show: set(hours) ? hours : 24,
      max_transmissions: set(max) ? max : undefined,
      show_frequency: set(freq) ? freq : true,
    };
    this._gridRows = config.grid_options?.rows;
    this._fit();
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

  set layout(layout) {
    this._layout = layout;
    this._fit();
  }

  // Sections view sets layout to "grid", and fixes the card's height when grid_options.rows is a number.
  _fit() {
    this.toggleAttribute("fit", this._layout === "grid" && typeof this._gridRows === "number");
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._feed) this._render();
    else if (
      hass.locale !== old.locale ||
      hass.localize !== old.localize ||
      hass.config?.time_zone !== old.config?.time_zone
    ) {
      this._localize();
      for (const row of this._rows.values()) this._localizeRow(row);
      this._render();
    } else if (!hass.states[this._config.entity] !== !old.states[this._config.entity]) {
      this._render();
    }
    // After a failure, retry when config changes: Home Assistant replaces it as integrations load.
    if (!this._unsub && (!this._loadError || hass.config !== old?.config)) this._subscribe();
  }

  connectedCallback() {
    clearInterval(this._timer);
    // Ages entries out of the window when nothing new arrives, and retries a failed subscription.
    this._timer = setInterval(() => {
      if (this._loadError) this._subscribe();
      this._render();
    }, 60000);
    this._subscribe();
    if (this._feed && this._top) this._feed.scrollTop = this._top;
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    if (this._audio) this._stopPlayback();
    this._unsubscribe();
    this._conn?.removeEventListener("ready", this._onReady);
    this._conn = undefined;
  }

  _subscribe() {
    if (!this._hass || !this._config || !this.isConnected) return;
    // Until the history integration loads, history/stream is an unknown command.
    if (!this._hass.config?.components?.includes("history")) {
      // Once Home Assistant has started, history isn't coming.
      if (this._hass.config.state === "RUNNING") {
        this._loadError = true;
        this._render();
      }
      return;
    }
    this._unsubscribe();
    // Before library 9.9, changing listeners while "ready" fires skips the next listener.
    if (this._conn !== this._hass.connection) {
      this._conn?.removeEventListener("ready", this._onReady);
      this._conn = this._hass.connection;
      this._conn.addEventListener("ready", this._onReady);
    }
    this._loadError = false;
    const { entity, hours_to_show } = this._config;
    const unsub = this._conn.subscribeMessage(
      (msg) => this._unsub === unsub && this._onHistory(msg),
      {
        type: "history/stream",
        entity_ids: [entity],
        start_time: new Date(Date.now() - hours_to_show * 3600000).toISOString(),
        include_start_time_state: false,
        // Otherwise a transmission repeating the previous text, an attribute-only change, is dropped.
        significant_changes_only: false,
        minimal_response: false,
        no_attributes: false,
      },
      { resubscribe: false },
    ); // A reconnect fires "ready", which subscribes from a fresh start_time.
    this._unsub = unsub;
    unsub.then(
      (stop) => {
        if (this._unsub === unsub) this._stop = stop;
        else stop().catch(() => {});
      },
      () => {
        if (this._unsub !== unsub) return;
        this._unsub = undefined;
        this._loadError = true;
        this._render();
      },
    );
  }

  _unsubscribe() {
    this._stop?.().catch(() => {});
    this._unsub = this._stop = undefined;
  }

  _onHistory(msg) {
    this._loaded = true;
    // History batches carry start_time; live changes don't, and only those are highlighted.
    const isNew = !("start_time" in msg);
    for (const { a } of msg.states?.[this._config.entity] || []) {
      const ts = Date.parse(a?.timestamp);
      if (!Number.isFinite(ts)) continue;
      const k = key(a);
      if (!this._transmissions.has(k)) this._transmissions.set(k, { e: a, isNew, ts });
    }
    this._render();
  }

  _build() {
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = /* HTML */ `<style>
        ${STYLE}
      </style>
      <ha-card>
        <header>
          <div class="badge"><ha-icon icon="mdi:radio-handheld"></ha-icon></div>
          <div>
            <h2></h2>
            <p class="count">
              <ha-icon icon="mdi:message-text-outline"></ha-icon><span class="n"></span
              ><ha-icon icon="mdi:history"></ha-icon><span class="period"></span>
            </p>
          </div>
          <span class="freq"></span>
        </header>
        <ol></ol>
      </ha-card>`;
    [this._title, this._count, this._n, this._period, this._freq, this._feed] = [
      "h2",
      "p.count",
      ".n",
      ".period",
      ".freq",
      "ol",
    ].map((s) => root.querySelector(s));
    this._rows = new Map();
    this._days = new Map();
    // Read here, as a removed card's list already reports 0.
    this._feed.addEventListener(
      "scroll",
      () => {
        this._top = this._feed.scrollTop;
      },
      { passive: true },
    );
    this._localize();
    this._audio = new Audio();
    for (const ev of ["play", "pause", "ended", "timeupdate", "durationchange", "error"]) {
      this._audio.addEventListener(ev, () => this._sync());
    }
  }

  // Applies the profile's language and its number, time, date and time zone settings the way the frontend does.
  _localize() {
    const {
      language = "en",
      number_format,
      time_format,
      date_format,
      time_zone,
    } = this._hass.locale || {};
    const numbers = {
      comma_decimal: ["en-US", "en"],
      decimal_comma: ["de", "es", "it"],
      space_comma: ["fr", "sv", "cs"],
      quote_decimal: ["de-CH"],
      none: "en-US",
      system: undefined,
    };
    this._numLocale = number_format in numbers ? numbers[number_format] : language;
    this._num = new Intl.NumberFormat(this._numLocale, { useGrouping: number_format !== "none" });
    this._hours = new Intl.NumberFormat(language, {
      style: "unit",
      unit: "hour",
      unitDisplay: "long",
    });
    const timeZone =
      time_zone === "local"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : this._hass.config?.time_zone;
    const h12 =
      time_format === "12" ||
      (time_format !== "24" &&
        new Date(2023, 0, 1, 22)
          .toLocaleString(time_format === "system" ? undefined : language)
          .includes("10"));
    this._time = new Intl.DateTimeFormat(language, {
      timeZone,
      hour: h12 ? "numeric" : "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: h12 ? "h12" : "h23",
    });
    this._date = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const dateLocale = date_format === "system" ? undefined : language;
    const day = new Intl.DateTimeFormat(dateLocale, {
      timeZone,
      weekday: "long",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    const order = {
      DMY: ["day", "month", "year"],
      MDY: ["month", "day", "year"],
      YMD: ["year", "month", "day"],
    }[date_format];
    // Keeps the language's separators and puts day, month and year in the chosen order.
    this._day = (ts) => {
      const parts = day.formatToParts(ts),
        values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      let i = 0;
      return parts
        .map((p) =>
          order && ["day", "month", "year"].includes(p.type) ? values[order[i++]] : p.value,
        )
        .join("");
    };
    const yesterday = new Intl.RelativeTimeFormat(dateLocale, { numeric: "auto" }).format(
      -1,
      "day",
    );
    this._yesterday = yesterday[0].toUpperCase() + yesterday.slice(1);
  }

  // Home Assistant's own translation for key, or the English fallback.
  _t(key, fallback, values) {
    return this._hass.localize?.(key, values) || fallback;
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._feed) this._build();
    const { entity, title, hours_to_show, max_transmissions, show_frequency } = this._config;
    const cutoff = Date.now() - hours_to_show * 3600000;
    for (const [k, t] of this._transmissions) if (!(t.ts > cutoff)) this._transmissions.delete(k);
    const recent = [...this._transmissions.values()].sort((x, y) => y.ts - x.ts);
    const shown = max_transmissions ? recent.slice(0, max_transmissions) : recent;
    const n = recent.length;
    this._title.textContent = title;
    this._title.hidden = !title;
    this._count.hidden = !this._loaded;
    this._n.textContent =
      shown.length < n
        ? `${this._num.format(shown.length)} / ${this._num.format(n)}`
        : this._num.format(n);
    this._period.textContent = this._hours.format(hours_to_show);
    const freq = recent[0]?.e.frequency;
    const mhz = Number(freq),
      digits = String(freq).split(".")[1]?.length ?? 0;
    const shownFreq = Number.isFinite(mhz)
      ? new Intl.NumberFormat(this._numLocale, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
          useGrouping: false,
        }).format(mhz)
      : freq;
    this._freq.textContent = `${shownFreq} MHz`;
    this._freq.hidden = !show_frequency || !freq;

    const today = this._date.format(Date.now());
    // Date-only strings parse as UTC midnight, so this is exactly one calendar day back, DST or not.
    const yesterday = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
    const rows = new Map(),
      days = new Map();
    const nodes = [];
    if (!this._hass.states[entity]) {
      nodes.push(
        this._note(
          "empty",
          this._t("ui.panel.lovelace.warning.entity_not_found", `Entity not available: ${entity}`, {
            entity,
          }),
        ),
      );
    } else if (this._loadError)
      nodes.push(
        this._note(
          "empty",
          this._t("ui.components.history_charts.error", "Unable to load history"),
        ),
      );
    else if (!this._loaded) {
      const li = this._note("empty", "");
      li.innerHTML = '<ha-icon class="spin" icon="mdi:loading" role="progressbar"></ha-icon>';
      li.firstChild.setAttribute("aria-label", this._t("ui.common.loading", "Loading"));
      nodes.push(li);
    } else {
      let lastDay = today;
      for (const t of shown) {
        const { e, ts } = t;
        const d = this._date.format(ts);
        if (d !== lastDay) {
          const li = this._days.get(d) || this._note("day", ""),
            label = d === yesterday ? this._yesterday : this._day(ts);
          if (li.textContent !== label) li.textContent = label;
          days.set(d, li);
          nodes.push(li);
        }
        lastDay = d;
        const k = key(e);
        const row = this._rows.get(k) || this._row(e, t.isNew);
        // A rebuilt row isn't highlighted again.
        t.isNew = false;
        rows.set(k, row);
        nodes.push(row);
      }
      if (!recent.length)
        nodes.push(
          this._note(
            "empty",
            this._t("ui.components.logbook.entries_not_found", "No activity found."),
          ),
        );
    }
    this._rows = rows;
    this._days = days;
    // A row past the maximum or out of the window takes its player controls with it.
    if (this._active && ![...rows.values()].includes(this._active)) this._stopPlayback();
    // Below the top, the first visible row stays put; at the top, new rows show.
    const feed = this._feed,
      top = feed.scrollTop,
      edge = feed.getBoundingClientRect().top;
    const anchor =
      top < 1
        ? undefined
        : [...feed.querySelectorAll("li.row")].find(
            (li) => li.getBoundingClientRect().bottom > edge,
          );
    const from = anchor?.offsetTop;
    this._place(nodes);
    feed.scrollTop =
      top < 1 ? 0 : top + (anchor?.parentNode === feed ? anchor.offsetTop - from : 0);
  }

  // Rows that stay are never detached, so they keep focus, playback and their highlight.
  _place(nodes) {
    const keep = new Set(nodes);
    for (const child of [...this._feed.children]) if (!keep.has(child)) child.remove();
    let at = this._feed.firstChild;
    for (const node of nodes)
      node === at ? (at = at.nextSibling) : this._feed.insertBefore(node, at);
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
    li.addEventListener("animationend", () => li.classList.remove("new"), { once: true });
    const time = document.createElement("time");
    time.dateTime = e.timestamp;
    const text = document.createElement("p");
    text.className = "text";
    text.textContent = e.text || "";
    li.append(time, text);
    if (String(e.audio_url).startsWith("media-source://")) {
      const button = document.createElement("button");
      button.innerHTML = '<ha-icon icon="mdi:play"></ha-icon>';
      button.addEventListener("click", () => this._toggle(li, e.audio_url));
      const player = document.createElement("div");
      player.className = "player";
      player.innerHTML =
        '<input type="range" min="0" step="any" value="0"><span class="clock"></span>';
      player.querySelector("input").addEventListener("input", (ev) => {
        if (this._active === li) this._audio.currentTime = ev.target.value;
      });
      li.append(button, player);
    }
    this._localizeRow(li);
    return li;
  }

  // Sets a row's time and player labels for the current locale.
  _localizeRow(li) {
    const time = li.querySelector("time"),
      button = li.querySelector("button");
    time.textContent = this._time.format(new Date(time.dateTime));
    if (!button) return;
    const playing = li.classList.contains("playing");
    const action = this._t(
      `ui.card.media_player.media_${playing ? "pause" : "play"}`,
      playing ? "Pause" : "Play",
    );
    const failed = li.classList.contains("failed") ? `, ${FAILED}` : "";
    button.setAttribute("aria-label", `${action} ${time.textContent}${failed}`);
    li.querySelector("input").setAttribute(
      "aria-label",
      this._t("ui.card.media_player.track_position", "Track position"),
    );
  }

  async _toggle(li, id) {
    const audio = this._audio;
    if (this._active === li && audio.src && !audio.error) {
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
      return;
    }
    this._stopPlayback();
    this._active = li;
    this._setStatus(li, "loading");
    try {
      // Signed when played: links expire, and a Home Assistant restart voids them.
      const { url } = await this._hass.callWS({
        type: "media_source/resolve_media",
        media_content_id: id,
      });
      if (this._active !== li) return;
      audio.src = url;
      await audio.play();
    } catch (err) {
      // A pause or another recording interrupted play(); that isn't a failure.
      if (this._active !== li || err?.name === "AbortError") return;
      this._setStatus(li, "failed");
    }
  }

  _stopPlayback() {
    const audio = this._audio;
    audio.pause();
    // Removing src alone keeps the recording loaded; load() unloads it.
    audio.removeAttribute("src");
    audio.load();
    if (this._active) this._setStatus(this._active, "idle");
    this._active = undefined;
  }

  // The only place a row's playback classes, icon, clock and label change.
  _setStatus(li, status, text = "") {
    li.classList.toggle("active", status !== "idle");
    li.classList.toggle("playing", status === "playing");
    li.classList.toggle("failed", status === "failed");
    const icon = { failed: "mdi:alert-circle-outline", playing: "mdi:pause" }[status] || "mdi:play";
    li.querySelector("button ha-icon").setAttribute("icon", icon);
    const loading = this._t("ui.common.loading", "Loading");
    li.querySelector(".clock").textContent = { loading, failed: FAILED }[status] ?? text;
    this._localizeRow(li);
  }

  _sync() {
    const li = this._active,
      audio = this._audio;
    // Without a source, the row's link is still being signed.
    if (!li || !audio.src) return;
    if (audio.error) return this._setStatus(li, "failed");
    const playing = !audio.paused && !audio.ended;
    this._setStatus(
      li,
      playing ? "playing" : "paused",
      `${clock(audio.currentTime)} / ${clock(audio.duration)}`,
    );
    const seek = li.querySelector("input");
    seek.max = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.value = audio.currentTime;
    seek.parentElement.style.setProperty(
      "--played",
      `${(100 * audio.currentTime) / (audio.duration || 1)}%`,
    );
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
