// Behaviour checks for the card; loaded by test.html before the card script.
// A block, as Home Assistant's is; container queries skip inline boxes.
customElements.define(
  "ha-card",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML =
        "<style>:host { display: block; }</style><slot></slot>";
    }
  },
);
customElements.define("ha-icon", class extends HTMLElement {});
const NOW = Date.UTC(2026, 5, 15, 16);
let clockNow = NOW;
Date.now = () => clockNow;
const setNow = (ms) => {
  clockNow = ms;
};
// Follows the HTML media rules the card relies on; events are queued as tasks.
class FakeAudio extends EventTarget {
  static last = null;
  static hold = false;
  paused = true;
  ended = false;
  error = null;
  currentTime = 0;
  duration = NaN;
  #src = "";
  #plays = [];
  constructor() {
    super();
    FakeAudio.last = this;
  }
  get src() {
    return this.#src;
  }
  set src(url) {
    this.#src = String(url);
    Object.assign(this, { paused: true, currentTime: 0, duration: NaN, error: null });
    this.#reject("AbortError");
  }
  removeAttribute(name) {
    if (name === "src") this.#src = "";
  }
  load() {
    if (this.#src) return;
    Object.assign(this, { paused: true, currentTime: 0, duration: NaN });
    this.#reject("AbortError");
  }
  play() {
    this.paused = false;
    return new Promise((resolve, reject) => {
      const play = { resolve, reject };
      this.#plays.push(play);
      setTimeout(() => {
        this.dispatchEvent(new Event("play"));
        if (!FakeAudio.hold) this.#settle([play]);
      });
    });
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    setTimeout(() => {
      this.dispatchEvent(new Event("timeupdate"));
      this.dispatchEvent(new Event("pause"));
      this.#reject("AbortError");
    });
  }
  start() {
    this.#settle(this.#plays);
  }
  progress(t, d) {
    Object.assign(this, { currentTime: t, duration: d });
    this.dispatchEvent(new Event("durationchange"));
    this.dispatchEvent(new Event("timeupdate"));
  }
  fail() {
    Object.assign(this, { error: { code: 4 }, paused: true });
    this.dispatchEvent(new Event("error"));
    this.#reject("NotSupportedError");
  }
  #settle(plays) {
    for (const p of [...plays]) {
      const i = this.#plays.indexOf(p);
      if (i >= 0) {
        this.#plays.splice(i, 1);
        p.resolve();
      }
    }
  }
  #reject(name) {
    this.#plays.splice(0).forEach((p) => p.reject(new DOMException(name, name)));
  }
}
window.Audio = FakeAudio;

const ENTITY = "sensor.rtl_fm_scanner_155_1075mhz_radio_transcription";
const m = 60000;
// One recorder row, as history/stream sends it.
const row = (minsAgo, text, audio = true) => ({
  s: text.slice(0, 255),
  lu: (NOW - minsAgo * m) / 1000,
  a: {
    text,
    frequency: "155.1075",
    timestamp: new Date(NOW - minsAgo * m).toISOString(),
    ...(audio ? { audio_url: `media-source://media_source/local/radio-audio/${minsAgo}.wav` } : {}),
  },
});
const day = (n) => new Date(NOW - n * 864e5).toISOString().slice(0, 10);
const at = (date, time, text) => ({
  s: text,
  lu: 0,
  a: { text, frequency: "155.1075", timestamp: `${date}T${time}Z` },
});
const hoursAgo = (h) => new Date(NOW - h * 36e5).toISOString();

const checks = [],
  mounted = [];
const check = (name, fn) => checks.push({ name, fn });
const ok = (cond, what) => {
  if (!cond) throw new Error(what);
};
const eq = (actual, expected, what) => {
  const a = JSON.stringify(actual),
    x = JSON.stringify(expected);
  if (a !== x) throw new Error(`${what}: expected ${x}, got ${a}`);
};
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const throws = (config, message) => {
  try {
    document.createElement("radio-transcriptions-card").setConfig(config);
    return false;
  } catch (err) {
    return err.message === message;
  }
};

// A fake Home Assistant connection; with manual, subscriptions wait for settle() or fail(err).
const env = ({ manual = false } = {}) => {
  const subs = [],
    calls = [],
    ready = [],
    config = { time_zone: "America/New_York", components: ["history"], state: "RUNNING" };
  const connection = {
    subscribeMessage: (cb, msg, opts) =>
      new Promise((resolve, reject) => {
        const sub = { cb, msg, opts, live: true, fail: reject };
        sub.settle = () =>
          resolve(async () => {
            sub.live = false;
          });
        subs.push(sub);
        if (!manual) sub.settle();
      }),
    // Listeners live in an array dispatched in place, as home-assistant-js-websocket before 9.9.0 does.
    addEventListener: (ev, fn) => ev === "ready" && ready.push(fn),
    removeEventListener: (ev, fn) =>
      ev === "ready" && ready.includes(fn) && ready.splice(ready.indexOf(fn), 1),
  };
  return {
    subs,
    calls,
    ready,
    connection,
    fireReady: () => ready.forEach((fn) => fn(connection)),
    hass: (extra = {}) => ({
      states: { [ENTITY]: { state: "", attributes: {} } },
      connection,
      callWS: async (msg) => {
        calls.push(msg);
        return { url: msg.media_content_id.split("/").pop() };
      },
      ...extra,
      // One object, as Home Assistant replaces config only when it changes.
      config: extra.config ? { ...config, ...extra.config } : config,
    }),
    // History batches carry start_time; live updates carry only states.
    push: (rows, { live = false, sub = subs.at(-1), id = ENTITY } = {}) =>
      sub.cb(
        live
          ? { states: { [id]: rows } }
          : {
              states: { [id]: rows },
              start_time: Date.now() / 1000 - 86400,
              end_time: Date.now() / 1000,
            },
      ),
  };
};
const mount = (config, hass, parent = document.body) => {
  const c = document.createElement("radio-transcriptions-card");
  c.setConfig(config);
  parent.append(c);
  c.hass = hass;
  mounted.push(c);
  return c;
};
const rows = (root) => [...root.querySelectorAll("li.row")];
const texts = (root) => rows(root).map((r) => r.querySelector("p").textContent);
const spinner = (root) =>
  root
    .querySelector('li.empty ha-icon[icon="mdi:loading"][role="progressbar"]')
    ?.getAttribute("aria-label") === "Loading";
const countOf = (root) =>
  [...root.querySelectorAll(".count span")].map((s) => s.textContent).join("|");

const seeded = () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(2000, "too old"), row(30, "older", false), row(5, ""), row(1, "<b>not bold</b>")]);
  return { e, card, root: card.shadowRoot };
};

check("subscribes to the entity's history", () => {
  const e = env();
  mount({ entity: ENTITY }, e.hass());
  const { msg, opts } = e.subs.at(-1);
  eq(msg.type, "history/stream", "type");
  eq(msg.entity_ids, [ENTITY], "entity_ids");
  ok(
    msg.include_start_time_state === false &&
      msg.significant_changes_only === false &&
      msg.minimal_response === false &&
      msg.no_attributes === false,
    "history flags",
  );
  eq(opts?.resubscribe, false, "resubscribe");
  eq(msg.start_time, hoursAgo(24), "start_time");
});
check("loading state before history arrives", () => {
  const root = mount({ entity: ENTITY }, env().hass()).shadowRoot;
  ok(spinner(root), "no spinner");
  ok(root.querySelector(".count").hidden, "count shown");
});
check("drops entries older than 24 h", () => eq(rows(seeded().root).length, 3, "rows"));
check("newest first", () => eq(texts(seeded().root)[0], "<b>not bold</b>", "first row"));
check("transcript text is not parsed as HTML", () =>
  ok(!seeded().root.querySelector("p b"), "bold element"),
);
check("empty text shows nothing", () => eq(texts(seeded().root)[1], "", "second row"));
check("no play button without a recording", () =>
  ok(!rows(seeded().root)[2].querySelector("button"), "button shown"),
);
check("count and frequency", () => {
  const { root } = seeded();
  eq(countOf(root), "3|24 hours", "count");
  ok(!root.querySelector(".count").hidden, "count hidden");
  eq(root.querySelector(".freq").textContent, "155.1075 MHz", "frequency");
});
check("history is not highlighted as new", () =>
  ok(!seeded().root.querySelector("li.new"), "row highlighted"),
);
check("play signs the media-source link", async () => {
  const { e, root } = seeded();
  rows(root)[0].querySelector("button").click();
  await wait(10);
  eq(e.calls.length, 1, "calls");
  eq(e.calls[0].type, "media_source/resolve_media", "type");
  ok(e.calls[0].media_content_id.endsWith("/1.wav"), `signed ${e.calls[0].media_content_id}`);
});
check("signed URL is what plays", async () => {
  const { root } = seeded();
  rows(root)[0].querySelector("button").click();
  await wait(10);
  eq(FakeAudio.last.src, "1.wav", "src");
  ok(rows(root)[0].classList.contains("active"), "row not active");
});
check("new transmission is highlighted", () => {
  const { e, root } = seeded();
  e.push([row(0, "brand new")], { live: true });
  ok(rows(root)[0].classList.contains("new"), "not highlighted");
  eq(texts(root)[0], "brand new", "first row");
});
check("active row survives a re-render", async () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(1, "a")]);
  const playing = rows(card.shadowRoot)[0];
  playing.querySelector("button").click();
  await wait(10);
  e.push([row(0, "brand new")], { live: true });
  ok(rows(card.shadowRoot)[1] === playing, "playing row was replaced");
  ok(playing.classList.contains("active"), "playing row lost its player");
});
check("a rewritten transmission shows once", () => {
  const { e, root } = seeded();
  e.push([row(0, "brand new")], { live: true });
  e.push([row(0, "brand new")], { live: true });
  eq(texts(root).filter((t) => t === "brand new").length, 1, "copies");
});
check("rows without a valid timestamp are skipped", () => {
  const { e, root } = seeded();
  e.push([row(0, "brand new")], { live: true });
  e.push(
    [
      { s: "unavailable", lu: NOW / 1000, a: { friendly_name: "Radio Transcription" } },
      { s: "x", lu: NOW / 1000, a: { text: "bad time", timestamp: "garbage" } },
    ],
    { live: true },
  );
  eq(rows(root).length, 4, "rows");
});
check("newest first across messages", () => {
  const { e, root } = seeded();
  e.push([row(0, "brand new")], { live: true });
  e.push([row(3, "in between")], { live: true });
  eq(texts(root).slice(0, 3), ["brand new", "<b>not bold</b>", "in between"], "rows");
});
check("other entities' rows are ignored", () => {
  const { e, root } = seeded();
  e.push([row(2, "other sensor")], { live: true, id: "sensor.other" });
  ok(!texts(root).includes("other sensor"), "other sensor shown");
});

// Two cards on one connection, which then reconnects.
const reconnected = async () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(0, "brand new")]);
  const dropped = e.subs.at(-1),
    second = mount({ entity: ENTITY }, e.hass()),
    mid = e.subs.length;
  // A real reconnect arrives after the card handled its subscriptions resolving.
  await wait();
  e.fireReady();
  await wait();
  const fresh = e.subs.slice(mid);
  e.push([row(0.5, "via first")], { live: true, sub: fresh[0] });
  e.push([row(0.6, "via second")], { live: true, sub: fresh[1] });
  return { e, card, second, dropped, mid, fresh };
};
const has = (c, t) => c.shadowRoot.textContent.includes(t);
check("reconnect subscribes each card again, once", async () => {
  const { card, second, fresh } = await reconnected();
  eq(fresh.length, 2, "new subscriptions");
  ok(
    fresh.every((s) => s.msg.entity_ids.join() === ENTITY),
    "wrong entity",
  );
  ok(
    [card, second].every((c) => has(c, "via first") !== has(c, "via second")),
    "a card got both or neither",
  );
});
check("reconnect leaves the dropped subscriptions alone", async () => {
  const { e, dropped, mid } = await reconnected();
  ok(dropped.live && e.subs[mid - 1].live, "a dropped subscription was stopped");
});
check("rows kept across a reconnect", async () =>
  ok(texts((await reconnected()).card.shadowRoot).includes("brand new"), "rows lost"),
);
check("disconnect unsubscribes", async () => {
  const { e, card, second, fresh } = await reconnected();
  const cardSub = has(card, "via first") ? fresh[0] : fresh[1];
  second.remove();
  card.remove();
  await wait();
  ok(!cardSub.live, "still subscribed");
  eq(e.ready.length, 0, "ready listeners");
});
check("ready after removal does nothing", async () => {
  const { e, card, second, mid } = await reconnected(),
    handlers = [...e.ready];
  second.remove();
  card.remove();
  await wait();
  handlers.forEach((fn) => fn(e.connection));
  eq(e.subs.length, mid + 2, "subscriptions");
});
check("missing sensor explains itself", () => {
  const card = mount({ entity: "sensor.nope" }, env().hass());
  eq(
    card.shadowRoot.querySelector("li.empty").textContent,
    "Entity not available: sensor.nope",
    "message",
  );
});
check("failed subscription explains itself", async () => {
  const e = env({ manual: true }),
    card = mount({ entity: ENTITY }, e.hass());
  e.subs.at(-1).fail(new Error("Unknown command."));
  await wait();
  eq(card.shadowRoot.querySelector("li.empty")?.textContent, "Unable to load history", "message");
});
check("entity is required", () =>
  ok(throws({}, "Set entity to the app's Radio Transcription sensor."), "no error"),
);
const hoursError = "hours_to_show must be a number greater than 0.",
  maxError = "max_transmissions must be a whole number of 1 or more.";
check("hours_to_show must be a positive number", () => {
  ok(throws({ entity: ENTITY, hours_to_show: 0 }, hoursError), "0 accepted");
  ok(throws({ entity: ENTITY, hours_to_show: "24" }, hoursError), '"24" accepted');
});
check("max_transmissions must be a whole number", () => {
  ok(throws({ entity: ENTITY, max_transmissions: 2.5 }, maxError), "2.5 accepted");
  ok(throws({ entity: ENTITY, max_transmissions: 0 }, maxError), "0 accepted");
});
check("show_frequency must be boolean", () =>
  ok(
    throws({ entity: ENTITY, show_frequency: "no" }, "show_frequency must be true or false."),
    "no error",
  ),
);
check("title must be text", () =>
  ok(throws({ entity: ENTITY, title: 5 }, "title must be text."), "no error"),
);

// A card with every option set, two sensors, and history pushed.
const optioned = () => {
  const e = env();
  const card = mount(
    {
      entity: ENTITY,
      title: "Fire dispatch",
      hours_to_show: 1,
      max_transmissions: 1,
      show_frequency: false,
    },
    e.hass({
      states: {
        [ENTITY]: { state: "", attributes: {} },
        "sensor.other": { state: "", attributes: {} },
      },
    }),
  );
  const sub = e.subs.at(-1);
  e.push([row(90, "too old"), row(20, "kept"), row(10, "newest")]);
  return { e, card, o: card.shadowRoot, sub };
};
check("title", () => eq(optioned().o.querySelector("h2").textContent, "Fire dispatch", "title"));
check("history starts hours_to_show back", () =>
  eq(optioned().sub.msg.start_time, hoursAgo(1), "start_time"),
);
check("maximum and period wording", () => {
  const { o } = optioned();
  eq(o.querySelectorAll("li.row").length, 1, "rows");
  eq(countOf(o), "1 / 2|1 hour", "count");
});
check("show_frequency false hides the badge", () =>
  ok(optioned().o.querySelector(".freq").hidden, "badge shown"),
);
check("a playing row pushed out by the maximum stops playing", async () => {
  const { e, card, o } = optioned();
  o.querySelector("li.row button").click();
  await wait(10);
  ok(!FakeAudio.last.paused, "did not start playing");
  e.push([row(5, "newer")], { live: true });
  ok(FakeAudio.last.paused, "still playing");
  ok(!o.querySelector("li.active") && !card._active, "player still shown");
});
check("other option changes re-render without resubscribing", () => {
  const { e, card, o, sub } = optioned();
  e.push([row(5, "newer")], { live: true });
  card.setConfig({ entity: ENTITY, title: "Fire", hours_to_show: 1, max_transmissions: 5 });
  ok(e.subs.at(-1) === sub, "resubscribed");
  eq(o.querySelector("h2").textContent, "Fire", "title");
  eq(countOf(o), "3|1 hour", "count");
  ok(!o.querySelector(".freq").hidden, "badge hidden");
});
check("changing hours_to_show resubscribes", async () => {
  const { e, card, o, sub } = optioned();
  card.setConfig({ entity: ENTITY, hours_to_show: 48 });
  await wait();
  const now = e.subs.at(-1);
  ok(now !== sub && !sub.live, "old subscription kept");
  eq(now.msg.start_time, hoursAgo(48), "start_time");
  ok(!o.querySelector("li.row"), "old rows shown");
  ok(spinner(o), "no spinner");
});
check("rows from the previous entity are ignored", async () => {
  const { e, card, o } = optioned();
  card.setConfig({ entity: ENTITY, hours_to_show: 48 });
  await wait();
  const previous = e.subs.at(-1);
  card.setConfig({ entity: "sensor.other", hours_to_show: 48 });
  e.push([row(5, "stale")], { sub: previous, live: true });
  eq(e.subs.at(-1).msg.entity_ids, ["sensor.other"], "entity_ids");
  ok(!o.textContent.includes("stale"), "stale row shown");
});
check("cleared fields fall back to defaults", () => {
  const { e, card, o } = optioned();
  card.setConfig({ entity: ENTITY, hours_to_show: undefined, max_transmissions: null, title: "" });
  e.push([row(5, "a"), row(6, "b")]);
  ok(o.querySelector("h2").hidden, "title shown");
  eq(countOf(o), "2|24 hours", "count");
});

check("a divider for each earlier day", () => {
  const e = env(),
    card = mount({ entity: ENTITY, hours_to_show: 96 }, e.hass({ config: { time_zone: "UTC" } }));
  e.push([
    at(day(2), "12:00:00", "two days ago"),
    at(day(1), "12:00:00", "yesterday"),
    at(day(0), "00:00:01", "today"),
  ]);
  const items = [...card.shadowRoot.querySelectorAll("li")];
  const dividers = items.filter((li) => li.classList.contains("day")).map((li) => li.textContent);
  eq(
    items
      .map((li) => (li.classList.contains("day") ? "D" : li.querySelector("p")?.textContent))
      .join("|"),
    "today|D|yesterday|D|two days ago",
    "order",
  );
  eq(dividers[0], "Yesterday", "first divider");
  ok(dividers[1] && dividers[1] !== "Yesterday", `second divider ${dividers[1]}`);
});
const prefs = (e, locale, time_zone = "UTC") =>
  e.hass({
    config: { time_zone },
    locale: {
      language: "en",
      time_format: "language",
      date_format: "language",
      time_zone: "server",
      ...locale,
    },
  });
const timeOf = (c) => c.shadowRoot.querySelector("li.row time").textContent.replace(/\s/g, " ");
const at3pm = at(day(1), "15:04:05", "x");
check("times follow the 12-hour setting and the server time zone", () => {
  const e = env(),
    card = mount(
      { entity: ENTITY, hours_to_show: 96 },
      prefs(e, { time_format: "12" }, "Asia/Tokyo"),
    );
  e.push([at3pm]);
  eq(timeOf(card), "12:04:05 AM", "time");
});
check("times follow changed 24-hour and local time zone settings", () => {
  const e = env(),
    card = mount(
      { entity: ENTITY, hours_to_show: 96 },
      prefs(e, { time_format: "12" }, "Asia/Tokyo"),
    );
  e.push([at3pm]);
  card.hass = prefs(e, { time_format: "24", time_zone: "local" }, "Asia/Tokyo");
  const local = new Date(at3pm.a.timestamp);
  eq(
    timeOf(card),
    [local.getHours(), local.getMinutes(), local.getSeconds()]
      .map((n) => String(n).padStart(2, "0"))
      .join(":"),
    "time",
  );
});
const [y, mo, dd] = day(2).split("-").map(Number),
  weekday = new Date(`${day(2)}T12:00:00Z`).getUTCDay();
check("older dividers follow the date format setting", () => {
  const e = env(),
    card = mount({ entity: ENTITY, hours_to_show: 96 }, prefs(e, { date_format: "DMY" }));
  e.push([at(day(2), "12:00:00", "old")]);
  eq(
    card.shadowRoot.querySelector("li.day").textContent,
    `${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][weekday]}, ${dd}/${mo}/${y}`,
    "divider",
  );
});
check("dividers follow the language", () => {
  const e = env(),
    card = mount({ entity: ENTITY, hours_to_show: 96 }, prefs(e, { language: "de" }));
  e.push([at(day(1), "12:00:00", "a"), at(day(2), "12:00:00", "b")]);
  eq(
    [...card.shadowRoot.querySelectorAll("li.day")].map((li) => li.textContent),
    [
      "Gestern",
      `${["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"][weekday]}, ${dd}.${mo}.${y}`,
    ],
    "dividers",
  );
});
const words = {
  "ui.panel.lovelace.warning.entity_not_found": "Nicht verfügbar: {entity}",
  "ui.components.logbook.entries_not_found": "Keine Aktivität.",
  "ui.card.media_player.media_play": "Abspielen",
  "ui.card.media_player.track_position": "Position",
};
const german = (e) => ({
  ...prefs(e, { language: "de", number_format: "decimal_comma" }),
  localize: (k, v) => (words[k] || "").replace("{entity}", v?.entity),
});
check("messages use Home Assistant's translations", () => {
  const e = env(),
    gone = mount({ entity: "sensor.nope" }, german(e)),
    quiet = mount({ entity: ENTITY }, german(e));
  e.push([]);
  eq(
    gone.shadowRoot.querySelector("li.empty").textContent,
    "Nicht verfügbar: sensor.nope",
    "missing sensor",
  );
  eq(quiet.shadowRoot.querySelector("li.empty").textContent, "Keine Aktivität.", "empty state");
});
const many = () => {
  const e = env(),
    card = mount({ entity: ENTITY, max_transmissions: 1 }, german(e));
  e.push(Array.from({ length: 1000 }, (_, i) => row(i / 100, `t${i}`)));
  return card.shadowRoot;
};
check("numbers and units follow the profile", () =>
  eq(countOf(many()), "1 / 1.000|24 Stunden", "count"),
);
check("player labels use Home Assistant's translations", () => {
  const root = many(),
    label = (sel) => root.querySelector(sel).getAttribute("aria-label");
  eq(
    label("li.row button"),
    `Abspielen ${root.querySelector("li.row time").textContent}`,
    "button",
  );
  eq(label("li.row input"), "Position", "seek bar");
});
check("a recording that can't load shows a warning icon", async () => {
  const e = env(),
    card = mount(
      { entity: ENTITY },
      e.hass({
        callWS: async () => {
          throw new Error("expired");
        },
      }),
    );
  e.push([row(1, "gone")]);
  card.shadowRoot.querySelector("li.row button").click();
  await wait(10);
  eq(
    card.shadowRoot.querySelector("li.row button ha-icon").getAttribute("icon"),
    "mdi:alert-circle-outline",
    "icon",
  );
});
check("retrying a recording that failed to sign plays that recording", async () => {
  const e = env(),
    signed = [];
  const card = mount(
    { entity: ENTITY },
    e.hass({
      callWS: async ({ media_content_id: id }) => {
        signed.push(id);
        if (signed.length === 2) throw new Error("offline");
        return { url: id.split("/").pop() };
      },
    }),
  );
  e.push([row(1, "A"), row(2, "B")]);
  const [rowA, rowB] = card.shadowRoot.querySelectorAll("li.row button");
  for (const button of [rowA, rowB, rowB]) {
    button.click();
    await wait(10);
  }
  eq(signed.length, 3, "signings");
  ok(FakeAudio.last.src.endsWith("2.wav"), `playing ${FakeAudio.last.src}`);
});
const scrolled = () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push(Array.from({ length: 40 }, (_, i) => row(i + 1, `r${i}`)));
  const feed = card.shadowRoot.querySelector("ol"),
    held = feed.querySelectorAll("li.row")[20];
  feed.scrollTop = 300;
  return { e, card, feed, held, place: () => held.offsetTop - feed.scrollTop };
};
check("scrolled down, a new transmission keeps the place and focus", () => {
  const { e, card, feed, held, place } = scrolled(),
    was = place();
  held.querySelector("button").focus({ preventScroll: true });
  e.push([row(0.1, "live")], { live: true });
  ok(feed.scrollTop > 300, `scrollTop ${feed.scrollTop}`);
  eq(place(), was, "held row offset");
  ok(card.shadowRoot.activeElement === held.querySelector("button"), "focus lost");
});
check("at the top, a new transmission shows", () => {
  const { e, feed } = scrolled();
  e.push([row(0.1, "live")], { live: true });
  feed.scrollTop = 0;
  e.push([row(0.05, "newest")], { live: true });
  eq(feed.scrollTop, 0, "scrollTop");
  eq(feed.querySelector("li.row p").textContent, "newest", "first row");
});

check("a re-render with nothing new leaves the list untouched", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(5, "today"), row(60 * 13, "yesterday")]);
  const watch = new MutationObserver(() => {});
  watch.observe(card.shadowRoot.querySelector("ol"), { childList: true });
  e.push([row(5, "today")], { live: true });
  eq(watch.takeRecords().length, 0, "list changes");
});
check("a new transmission adds only its own row", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(5, "a"), row(6, "b")]);
  const watch = new MutationObserver(() => {});
  watch.observe(card.shadowRoot.querySelector("ol"), { childList: true });
  e.push([row(1, "new")], { live: true });
  const records = watch.takeRecords(),
    added = records.flatMap((r) => [...r.addedNodes]);
  eq(
    [added.length, records.flatMap((r) => [...r.removedNodes]).length],
    [1, 0],
    "added and removed nodes",
  );
  eq(added[0].querySelector("p").textContent, "new", "added row");
});
check("a highlight doesn't replay on later re-renders", async () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(60, "old")]);
  e.push([row(1, "live")], { live: true });
  const li = card.shadowRoot.querySelector("li.new");
  // Sent by hand: headless runs render no frames during the checks.
  li.dispatchEvent(new AnimationEvent("animationend"));
  e.push([row(1, "live")], { live: true });
  eq(li.getAnimations().length, 0, "running animations");
});
check("a highlight doesn't replay when the card is shown again", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(60, "old")]);
  e.push([row(1, "live")], { live: true });
  const li = card.shadowRoot.querySelector("li.new");
  // Sent by hand: headless runs render no frames during the checks.
  li.dispatchEvent(new AnimationEvent("animationend"));
  card.remove();
  document.body.append(card);
  ok(!li.classList.contains("new"), "row still marked new");
  eq(li.getAnimations().length, 0, "running animations");
});
check("a late transmission above the visible rows keeps the place", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push(Array.from({ length: 40 }, (_, i) => row(i + 1, `r${i}`)));
  const feed = card.shadowRoot.querySelector("ol"),
    held = rows(card.shadowRoot)[20];
  feed.scrollTop = 600;
  const was = held.offsetTop - feed.scrollTop;
  e.push([row(5.5, "late")], { live: true });
  eq(held.offsetTop - feed.scrollTop, was, "held row's place");
});
check("after midnight the dividers relabel without moving rows", () => {
  const e = env(),
    card = mount({ entity: ENTITY, hours_to_show: 96 }, e.hass({ config: { time_zone: "UTC" } }));
  e.push([at(day(0), "10:00:00", "today"), at(day(1), "10:00:00", "yesterday")]);
  const root = card.shadowRoot,
    watch = new MutationObserver(() => {});
  watch.observe(root.querySelector("ol"), { childList: true });
  setNow(NOW + 864e5);
  e.push([at(day(0), "10:00:00", "today")], { live: true });
  const labels = [...root.querySelectorAll("li.day")].map((li) => li.textContent);
  eq(labels[0], "Yesterday", "first divider");
  ok(labels[1] && labels[1] !== "Yesterday", "second divider names its day");
  eq(
    watch
      .takeRecords()
      .flatMap((r) => [...r.removedNodes])
      .filter((n) => n.classList.contains("row")).length,
    0,
    "rows removed",
  );
});
check("showing the card again keeps the scroll place", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push(Array.from({ length: 40 }, (_, i) => row(i + 1, `r${i}`)));
  const feed = card.shadowRoot.querySelector("ol");
  feed.scrollTop = 300;
  // Sent by hand: headless runs render no frames during the checks.
  feed.dispatchEvent(new Event("scroll"));
  card.remove();
  document.body.append(card);
  eq(feed.scrollTop, 300, "scrollTop");
});

check("a subscription that completes after a reconnect is stopped", async () => {
  const e = env({ manual: true }),
    card = mount({ entity: ENTITY }, e.hass());
  const [first] = e.subs;
  e.fireReady();
  const second = e.subs[1];
  second.settle();
  first.settle();
  await wait();
  ok(!first.live && second.live, "only the newest subscription is live");
  card.remove();
  await wait();
  ok(!second.live, "removal left the newest subscription live");
});
check("messages from a replaced subscription are ignored", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass()),
    old = e.subs[0];
  card.setConfig({ entity: ENTITY, hours_to_show: 48 });
  e.push([row(5, "late batch")], { sub: old });
  ok(spinner(card.shadowRoot), "stopped loading");
  eq(rows(card.shadowRoot).length, 0, "rows");
});
check("a failed subscription is retried a minute later, not on every update", async () => {
  const e = env({ manual: true }),
    card = mount({ entity: ENTITY }, e.hass());
  e.subs[0].fail(new Error("Unknown command."));
  await wait();
  card.hass = e.hass();
  eq(e.subs.length, 1, "subscriptions after an update");
  await wait(61000);
  eq(e.subs.length, 2, "subscriptions after a minute");
  e.subs[1].settle();
  e.push([row(1, "back")]);
  eq(texts(card.shadowRoot), ["back"], "rows after the retry");
});
check("waits for the history integration before subscribing", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass({ config: { components: [], state: "STARTING" } }));
  eq(e.subs.length, 0, "subscriptions while history loads");
  ok(spinner(card.shadowRoot), "not loading");
  card.hass = e.hass();
  eq(e.subs.length, 1, "subscriptions once history is loaded");
});
check("without the history integration, the card says it can't load history", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass({ config: { components: [] } }));
  eq(e.subs.length, 0, "subscriptions");
  eq(card.shadowRoot.querySelector("li.empty")?.textContent, "Unable to load history", "message");
  const open = mount({ entity: ENTITY }, e.hass({ config: { components: [], state: "STARTING" } }));
  open.hass = e.hass({ config: { components: [] } });
  eq(
    open.shadowRoot.querySelector("li.empty")?.textContent,
    "Unable to load history",
    "once started",
  );
});
check("the card notices the sensor appearing", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass({ states: {} }));
  card.hass = e.hass();
  ok(
    !card.shadowRoot.textContent.includes("Entity not available"),
    "still says the entity is missing",
  );
});

check("switching recordings resets the previous row", async () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(1, "A"), row(2, "B")]);
  const [a, b] = rows(card.shadowRoot);
  a.querySelector("button").click();
  await wait(10);
  b.querySelector("button").click();
  await wait(10);
  eq(a.querySelector("button ha-icon").getAttribute("icon"), "mdi:play", "first row's icon");
  ok(a.querySelector("button").getAttribute("aria-label").startsWith("Play "), "first row's label");
  ok(!a.classList.contains("active"), "first row still active");
});
check("a row being signed shows Loading, not the previous recording's time", async () => {
  let release;
  const sign = async ({ media_content_id: id }) =>
    id.endsWith("/2.wav")
      ? new Promise((r) => (release = () => r({ url: "2.wav" })))
      : { url: "1.wav" };
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass({ callWS: sign }));
  e.push([row(1, "A"), row(2, "B")]);
  const [a, b] = rows(card.shadowRoot);
  a.querySelector("button").click();
  await wait(10);
  FakeAudio.last.progress(7, 12);
  b.querySelector("button").click();
  await wait(10);
  eq(b.querySelector(".clock").textContent, "Loading", "clock while signing");
  release();
  await wait(10);
  eq(b.querySelector(".clock").textContent, "0:00 / -:--", "clock once playing");
});
check("pausing before playback starts is not an error", async () => {
  FakeAudio.hold = true;
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(1, "A")]);
  const button = rows(card.shadowRoot)[0].querySelector("button");
  button.click();
  await wait(10);
  button.click();
  await wait(10);
  eq(button.querySelector("ha-icon").getAttribute("icon"), "mdi:play", "icon");
});
check("a recording that can't load says so", async () => {
  const failing = async () => {
    throw new Error("expired");
  };
  for (const [hassExtra, after] of [
    [{ callWS: failing }, () => {}],
    [{}, () => FakeAudio.last.fail()],
  ]) {
    const e = env(),
      card = mount({ entity: ENTITY }, e.hass(hassExtra));
    e.push([row(1, "gone")]);
    const li = rows(card.shadowRoot)[0];
    li.querySelector("button").click();
    await wait(10);
    after();
    await wait(10);
    eq(li.querySelector(".clock").textContent, "Couldn't load this recording", "clock");
    ok(
      li
        .querySelector("button")
        .getAttribute("aria-label")
        .endsWith(", Couldn't load this recording"),
      "button label",
    );
  }
});
check("removing the card while a link is signed doesn't play", async () => {
  let release;
  const e = env(),
    card = mount(
      { entity: ENTITY },
      e.hass({ callWS: () => new Promise((r) => (release = () => r({ url: "1.wav" }))) }),
    );
  e.push([row(1, "A")]);
  rows(card.shadowRoot)[0].querySelector("button").click();
  await wait(10);
  card.remove();
  release();
  await wait(10);
  ok(FakeAudio.last.paused, "audio plays after removal");
});

const lines = (el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
};
check("times stay on one line and the text lines up", () => {
  for (const language of ["en", "ko"]) {
    const e = env(),
      card = mount(
        { entity: ENTITY },
        e.hass({
          config: { time_zone: "UTC" },
          locale: {
            language,
            time_format: "12",
            date_format: "language",
            number_format: "language",
            time_zone: "server",
          },
        }),
      );
    e.push([at(day(0), "10:22:05", "ten"), at(day(0), "09:22:05", "nine")]);
    for (const li of rows(card.shadowRoot))
      eq(
        lines(li.querySelector("time")),
        1,
        `${language} lines in ${li.querySelector("time").textContent}`,
      );
    eq(
      new Set(rows(card.shadowRoot).map((li) => li.querySelector("p").getBoundingClientRect().left))
        .size,
      1,
      `${language} text start positions`,
    );
  }
});
check("in a narrow card the text sits under the time", () => {
  const box = document.createElement("div");
  box.style.width = "360px";
  document.body.append(box);
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass(), box);
  e.push([row(1, "narrow")]);
  const li = rows(card.shadowRoot)[0],
    time = li.querySelector("time").getBoundingClientRect(),
    text = li.querySelector("p").getBoundingClientRect();
  box.remove();
  ok(text.top >= time.bottom - 1, "text beside the time");
  eq(Math.round(text.left), Math.round(time.left), "text start");
});
// A card in a box of the given height (0 for none), as Home Assistant lays it out.
const sized = (height, layout, config, count) => {
  const box = document.createElement("div");
  if (height) box.style.height = `${height}px`;
  document.body.append(box);
  const e = env(),
    card = mount({ entity: ENTITY, ...config }, e.hass(), box);
  card.layout = layout;
  e.push(Array.from({ length: count }, (_, i) => row(i + 1, `r${i}`)));
  const list = card.shadowRoot.querySelector("ol"),
    size = {
      card: card.shadowRoot.querySelector("ha-card").getBoundingClientRect(),
      list: list.getBoundingClientRect(),
      row: rows(card.shadowRoot)[0].getBoundingClientRect().height,
      scrolls: list.scrollHeight > list.clientHeight,
    };
  box.remove();
  return size;
};
check("a card given a height in sections view fits its list to it", () => {
  const rows4 = { grid_options: { rows: 4 } };
  const short = sized(300, "grid", rows4, 30);
  ok(short.list.bottom <= short.card.bottom + 0.5, "last rows cut off");
  ok(short.scrolls, "list doesn't scroll");
  const tall = sized(800, "grid", rows4, 30);
  eq(Math.round(tall.list.bottom), Math.round(tall.card.bottom), "list bottom");
  eq(sized(800, "grid", rows4, 2).row, sized(0, undefined, {}, 2).row, "row height");
});
check("without a set height the list stays at most 420px tall", () => {
  for (const [name, layout, config] of [
    ["masonry", undefined, {}],
    ["sections with automatic rows", "grid", {}],
    ["masonry with rows from sections", undefined, { grid_options: { rows: 4 } }],
  ]) {
    const { list } = sized(0, layout, config, 30);
    ok(list.height < 440, `${name}: list height ${list.height}`);
  }
});

check("a cleared show_frequency shows the badge", () => {
  const e = env(),
    card = mount({ entity: ENTITY, show_frequency: "" }, e.hass());
  e.push([row(1, "x")]);
  ok(!card.shadowRoot.querySelector(".freq").hidden, "badge hidden");
});
check("the frequency follows the number format", () => {
  const e = env(),
    card = mount(
      { entity: ENTITY },
      e.hass({ locale: { language: "de", number_format: "decimal_comma" } }),
    );
  e.push([row(1, "x")]);
  eq(card.shadowRoot.querySelector(".freq").textContent, "155,1075 MHz", "badge");
});

check("after a restart, history loading late is picked up at once", async () => {
  const e = env({ manual: true }),
    card = mount({ entity: ENTITY }, e.hass());
  e.subs[0].settle();
  await wait();
  e.fireReady();
  e.subs[1].fail(new Error("Unknown command."));
  await wait();
  card.hass = e.hass({ config: { components: [], state: "STARTING" } });
  eq(e.subs.length, 2, "subscriptions while history loads");
  card.hass = e.hass({ config: { components: ["history"] } });
  eq(e.subs.length, 3, "subscriptions once history loads");
});
check("a highlight doesn't replay when its row is rebuilt", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([row(60, "old")]);
  e.push([row(1, "live")], { live: true });
  card.hass = e.hass({ states: {} });
  card.hass = e.hass();
  ok(!card.shadowRoot.querySelector("li.new"), "row highlighted again");
});

check("listed in the card picker", () => {
  const entry = (window.customCards || []).find((c) => c.type === "radio-transcriptions-card");
  ok(entry?.preview === true && !!entry.name, "missing or no preview");
  eq(
    entry.documentationURL,
    "https://github.com/sneak-it/ha-radio-transcription-card",
    "documentationURL",
  );
});
const Card = () => customElements.get("radio-transcriptions-card");
const form = () => Card().getConfigForm?.() || { schema: [] };
check("editor form fields", () => {
  const { schema } = form();
  const names = (schema) => schema.flatMap((f) => (f.schema ? names(f.schema) : [f.name]));
  const entityField = schema.find((f) => f.name === "entity");
  eq(names(schema).join(), "entity,title,hours_to_show,max_transmissions,show_frequency", "fields");
  eq(entityField.required, true, "entity required");
  eq(
    entityField.selector.entity.filter,
    { domain: "sensor", integration: "mqtt" },
    "entity filter",
  );
  eq(schema.find((f) => f.name === "show_frequency").default, true, "show_frequency default");
});
check("editor uses Home Assistant's labels", () => {
  eq(
    form().computeLabel?.({ name: "title" }, () => "x"),
    undefined,
    "title label",
  );
  eq(
    form().computeLabel?.({ name: "max_transmissions" }, (k) =>
      k === "ui.panel.lovelace.editor.card.generic.maximum" ? "Maximum" : "",
    ),
    "Maximum",
    "maximum label",
  );
});
check("editor helper names the recorder", () =>
  ok(/recorder/.test(form().computeHelper?.({ name: "hours_to_show" })), "no recorder in helper"),
);
check("stub picks the app's transcription sensor", () => {
  const registries = {
    entities: {
      "sensor.x_radio_audio_recording": {
        entity_id: "sensor.x_radio_audio_recording",
        device_id: "d1",
      },
      [ENTITY]: { entity_id: ENTITY, device_id: "d1" },
      "sensor.acme": { entity_id: "sensor.acme", device_id: "d2" },
    },
    devices: { d1: { manufacturer: "RTL-FM Transcriber" }, d2: { manufacturer: "Acme" } },
  };
  eq(Card().getStubConfig?.(env().hass(registries)).entity, ENTITY, "entity");
});
check("stub falls back to an empty entity", () =>
  eq(Card().getStubConfig?.(env().hass({ entities: {}, devices: {} })).entity, "", "entity"),
);
check("empty state", () => {
  const e = env(),
    card = mount({ entity: ENTITY }, e.hass());
  e.push([]);
  eq(card.shadowRoot.querySelector("li.empty").textContent, "No activity found.", "message");
});

// Errors thrown in handlers and timers, and unhandled rejections, never reach the check.
const stray = [];
addEventListener("error", (ev) => stray.push(ev.message));
addEventListener("unhandledrejection", (ev) =>
  stray.push(`Uncaught (in promise) ${ev.reason?.message ?? ev.reason}`),
);

// Runs once the card script has loaded.
addEventListener("load", async () => {
  const lines = [];
  let passed = 0;
  for (const { name, fn } of checks) {
    setNow(NOW);
    FakeAudio.hold = false;
    let error;
    try {
      await fn();
    } catch (err) {
      error = err?.message ?? String(err);
    }
    mounted.splice(0).forEach((c) => c.remove());
    await wait();
    if (stray.length) error ??= stray.join("; ");
    stray.length = 0;
    if (error === undefined) {
      passed++;
      lines.push(`PASS ${name}`);
    } else lines.push(`FAIL ${name}: ${error}`);
  }
  lines.push(`DONE ${passed}/${checks.length}`);
  document.getElementById("out").textContent = "\n" + lines.join("\n") + "\n";
});
