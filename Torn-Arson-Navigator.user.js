// ==UserScript==
// @name         Torn-Arson-Navigator
// @namespace    https://github.com/ShavedW00kie/
// @version      1.0.5
// @description  Highlights the current and upcoming item for the selected Torn Arson job, with Safety and nerve-saving Efficiency modes.
// @author       ShavedW00kie (Torn: ThaWookie [2954173] )
// @license      BSD-3-Clause
// @match        https://www.torn.com/page.php?sid=crimes*
// @match        https://www.torn.com/page.php?*&sid=crimes*
// @match        https://torn.com/page.php?sid=crimes*
// @match        https://torn.com/page.php?*&sid=crimes*
// @grant        GM_info
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM.setClipboard
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM_addStyle
// @run-at       document-end
// @noframes
// ==/UserScript==

(function (GM_info) {
    "use strict";
    // Copyright (c) 2026 ShavedW00kie. Full BSD-3-Clause notice in the embedded modules.
    // Game rules: Emforus, Torn forum thread 16510947. Inventory hints always come from the open game UI.
    const PANEL = "tw-arson-navigator";
    const MODE_KEY = "ShavedW00kie.arsonNavigator.mode.v1";
    const modeOK = value => value === "safety" || value === "efficiency";
    const onArson = () => new URLSearchParams(location.search).get("sid") === "crimes" &&
        /^#\/arson(?:$|[/?&])/i.test(location.hash);
    const cssPart = name => ':is([class^="' + name + '___"],[class*=" ' + name + '___"])';
    const q = (el, selector) => el ? el.querySelector(selector) : null;
    const all = (el, selector) => el ? Array.from(el.querySelectorAll(selector)) : [];
    const clean = value => String(value || "").replace(/\s+/g, " ").trim();
    const norm = value => clean(value).toLowerCase().replace(/[’‘]/g, "'").replace(/[‐‑–\u2014]/g, "-");
    const aria = el => clean(el && el.getAttribute("aria-label"));
    const visible = el => Boolean(el && el.isConnected && el.getClientRects().length &&
        !el.closest("[hidden],[inert]") && getComputedStyle(el).visibility !== "hidden");
    const firstVisible = nodes => nodes.find(visible) || null;
    const ROW = ".crime-option," + cssPart("crimeOption");
    const WRAPPER = cssPart("crimeOptionWrapper");
    const MENU = cssPart("itemSelector") + ',[data-testid="arson-item-selector"]';
    const TRIGGER = 'button[aria-label="Select item" i],button[aria-label="Change item" i],button' + cssPart("itemButton");
    const REQUEST = cssPart("requestIcon");
    const REQUESTS = cssPart("requestIcons");
    const COMMIT = cssPart("commitButtonSection") + ",.commit-button,.commit-button-button," +
        cssPart("commitButton") + "," + cssPart("mobileCommitButtonSection");
    const CONTROL = 'button,[role="button"],input[type="button"],input[type="submit"]';
    const MOTIVES = new Set(["vendetta", "business", "emotional", "intimidation", "cover-up",
        "cover up", "criminal", "superstition", "ideological", "redevelopment", "fraud"]);
    const groups = { igniter: /\bignit(?:e|o)rs?\b/, liquid: /\bliquids?\b/, solid: /\bsolids?\b/,
        gas: /\b(?:gases|gas|gaseous)\b/, dampener: /\bdamp(?:en)?ers?\b/,
        evidence: /\bevidence\b|\bmiscellaneous\b/ };
    const fuels = new Set(["liquid", "solid", "gas"]);
    const groupOf = text => Object.keys(groups).find(key => groups[key].test(norm(text))) || "";

    // Discrete Torn game values from the supplied player chart. Risk is an ordinal
    // tie-breaker (lower is preferable). Points are nominal game intensity, never
    // a prediction of final damage, a failure probability, or a number of placements.
    // Columns: picker group, initial game risk, active game risk, nominal points.
    const CARDS = {
        "gasoline": ["liquid", 1, 3, 5], "diesel": ["liquid", 0, 0, 5.25],
        "kerosene": ["liquid", 1, 1, 5.25], "potassium nitrate": ["solid", 1, 0, 31.25],
        "magnesium shavings": ["solid", 2, 2, 27.5], "thermite": ["solid", 2, 3, 22.5],
        "oxygen tank": ["gas", 2, 0, 20], "methane tank": ["gas", 2, 1, 15.6],
        "hydrogen tank": ["gas", 2, 1, 14], "windproof lighter": ["igniter", 0, 0, 0],
        "lighter": ["igniter", 0, 0, 0], "molotov cocktail": ["igniter", 2, 2, 0],
        "flamethrower": ["igniter", 3, 3, 0], "blanket": ["dampener", 3, 3, 0],
        "sand": ["dampener", 1, 1, 0], "fire extinguisher": ["dampener", 0, 0, 0]
    };
    // These are the specialty badges and spread scores on the supplied Torn cards.
    // Use them only for item ranking. A card's badge cannot certify the final payout.
    const SPECIALTIES = {
        insurance: new Set(["kerosene", "potassium nitrate", "oxygen tank", "methane tank", "hydrogen tank"]),
        accidental: new Set(["kerosene", "potassium nitrate", "oxygen tank", "methane tank", "hydrogen tank"]),
        suspicious: new Set(["gasoline", "magnesium shavings"]),
        visibility: new Set(["diesel", "magnesium shavings"])
    };
    const GAME_SPREAD = { gasoline: 0.375, diesel: 0.16, kerosene: 0.25,
        "oxygen tank": 0.65625, "methane tank": 0.8366, "hydrogen tank": 1 };
    const ALIASES = { "saltpetre": "potassium nitrate", "saltpeter": "potassium nitrate",
        "magnesium": "magnesium shavings", "oxygen": "oxygen tank", "methane": "methane tank",
        "hydrogen": "hydrogen tank", "fire blanket": "blanket", "molotov": "molotov cocktail" };
    const cardKey = name => ALIASES[norm(name)] || norm(name);
    // Exact location AND story. The nine confirmed quest props in the attachment.
    const QUEST_PROPS = new Map([
        ["mobile home|cooked and burned", "Ammonia"], ["shack|smoke out", "Cannabis"],
        ["funeral director|specter of destruction", "Elephant Statue"],
        ["funeral director|spectre of destruction", "Elephant Statue"],
        ["church|visions of the savory", "Family Photo"], ["firework store|sky high prices", "Glitter Bomb"],
        ["bookies|hot out of the gate", "Gold Tooth"], ["bazaar|bang for your buck", "Grenade"],
        ["candle shop|a treat for the tricked", "Kabuki Mask"], ["motorcycle club|burn rubber", "Mayan Statue"]
    ]);
    const MyDebug = initializeModularDebugger(GM_info.script.name);
    const debug = (event, details = {}, level = "INFO") => MyDebug.log({ event, ...details }, level);
    let mode = "safety";
    let modeRevision = 0;
    let writes = Promise.resolve();
    let storageStatus = "Reading your saved mode…";
    let latestSave = 0;

    // TornPDA injects this per-script async object directly. A GM shim on a
    // WebView may still use page storage, so probe the native bridge first.
    function preferenceStores() {
        const stores = [];
        if (typeof PDA_storage !== "undefined" && typeof PDA_storage?.get === "function" &&
                typeof PDA_storage.set === "function") {
            stores.push({ name: "TornPDA native", read: () => PDA_storage.get(MODE_KEY, null),
                write: data => PDA_storage.set(MODE_KEY, data) });
        }
        if (typeof GM_getValue === "function" && typeof GM_setValue === "function") {
            stores.push({ name: "Userscript manager", read: () => GM_getValue(MODE_KEY, null),
                write: data => GM_setValue(MODE_KEY, data) });
        } else if (typeof GM !== "undefined" && typeof GM?.getValue === "function" && typeof GM.setValue === "function") {
            stores.push({ name: "Userscript manager", read: () => GM.getValue(MODE_KEY, null),
                write: data => GM.setValue(MODE_KEY, data) });
        }
        stores.push({ name: "Browser", read: () => localStorage.getItem(MODE_KEY),
            write: data => localStorage.setItem(MODE_KEY, JSON.stringify(data)) });
        return stores;
    }
    function parsePreference(raw) {
        if (modeOK(raw)) return { mode: raw, updated: 0 };
        if (typeof raw === "string") {
            try { raw = JSON.parse(raw); } catch (_) { return null; }
        }
        if (!modeOK(raw?.mode) || !Number.isSafeInteger(raw.updated) || raw.updated < 0) return null;
        return { mode: raw.mode, updated: raw.updated };
    }
    function showStorage(message) {
        storageStatus = message;
        if (ui) setText(ui.storage, message);
    }
    function queuePreference(data, stores) {
        const revision = modeRevision;
        writes = writes.then(async () => {
            for (const store of stores) {
                if (revision !== modeRevision) return;
                try {
                    await store.write(data);
                    if (revision === modeRevision) showStorage("Settings storage · " + store.name);
                    debug("Mode saved", { provider: store.name, mode: data.mode });
                    return;
                } catch (error) {
                    debug("Storage write failed", { provider: store.name, quota: error?.code === "QuotaExceeded" }, "WARN");
                }
            }
            if (revision === modeRevision) showStorage("Storage unavailable. This mode lasts for this session.");
        });
    }
    async function loadMode() {
        const revision = modeRevision;
        const stores = preferenceStores();
        let preferred = null;
        let chosen = null;
        // Read this single key once per store. A newer fallback can exist after
        // an app quota error. A tie goes to native storage, including legacy strings.
        for (const store of stores) {
            try {
                const data = parsePreference(await store.read());
                if (revision !== modeRevision) return;
                preferred ||= store;
                if (data && (!chosen || data.updated > chosen.data.updated)) chosen = { store, data };
            } catch (_) {
                debug("Storage read failed", { provider: store.name }, "WARN");
            }
        }
        if (revision !== modeRevision) return;
        if (chosen) {
            latestSave = chosen.data.updated;
            mode = chosen.data.mode;
        }
        const provider = chosen?.store || preferred;
        showStorage(provider ? "Settings storage · " + provider.name : "Storage unavailable. This mode lasts for this session.");
        if (chosen && preferred && preferred !== chosen.store) {
            // Migrate without deleting the working fallback. A failed migration
            // does not imply that the original data was lost.
            const prior = chosen;
            writes = writes.then(async () => {
                if (revision !== modeRevision) return;
                try {
                    await preferred.write(prior.data);
                    if (revision === modeRevision) showStorage("Settings storage · " + preferred.name);
                } catch (_) {
                    debug("Retained earlier preference", { provider: prior.store.name }, "WARN");
                }
            });
        }
        schedule();
    }
    function saveMode(value) {
        if (!modeOK(value)) return;
        mode = value;
        modeRevision++;
        latestSave = Math.max(Date.now(), latestSave + 1);
        showStorage("Saving mode…");
        queuePreference({ mode, updated: latestSave }, preferenceStores());
        debug("Mode changed", { mode });
        schedule();
    }

    function identity(row) {
        const section = q(row, cssPart("titleSection") + ",.crime-option-title");
        const scenario = q(section || row, cssPart("scenario") + ',[data-role="scenario"]');
        const title = q(section || row, cssPart("location") + "," + cssPart("title") + ',[data-role="location"]');
        let story = clean(scenario && scenario.textContent);
        let place = clean(title && title.textContent);
        if (scenario?.previousElementSibling) place = clean(scenario.previousElementSibling.textContent) || place;
        if (title?.contains(scenario) && story && place.endsWith(story)) place = clean(place.slice(0, -story.length));
        if (section && (!story || !place)) {
            const lines = (section.innerText || "").split(/\n/).map(clean).filter(Boolean);
            if (lines.length >= 2) { place ||= lines[0]; story ||= lines[1]; }
        }
        const key = place && story ? norm(place) + "|" + norm(story) : "";
        return { place, story, key };
    }
    // A compact crime button can show only the nerve cost. Inspect just this
    // job's action controls, never its title, requests, other rows or picker.
    function controlAction(el, row) {
        const scoped = Boolean(el.closest(COMMIT));
        const verbs = new Set();
        const scan = value => {
            const s = norm(value).replace(/_/g, " ");
            if (!s || s.length > 180) return;
            if (!scoped && !/^(?:attempt\s+)?(?:plant|inquire|breach|place|ignite|stoke|dampen|collect|abandon)(?![a-z])/.test(s)) return;
            for (const match of s.matchAll(/(?:^|[^a-z])(plant|inquire|breach|place|ignite|stoke|dampen|collect|abandon)(?![a-z])/g)) {
                verbs.add(match[1]);
            }
        };
        scan(el.innerText);
        const attrs = ["aria-label", "title", "data-action", "data-label", "data-testid", "alt", "value"];
        for (const node of [el, ...all(el, "[aria-label],[aria-labelledby],[data-action],[data-label],[data-testid],[title],[alt],[value],svg title")]) {
            if (node !== el && !visible(node) && node.localName !== "title") continue;
            for (const attr of attrs) scan(node.getAttribute(attr));
            if (node.localName === "title" && visible(node.closest("svg"))) scan(node.textContent);
            for (const id of clean(node.getAttribute("aria-labelledby")).split(" ").filter(Boolean)) {
                const label = document.getElementById(id);
                if (label && row.contains(label) && !label.closest(MENU + "," + REQUESTS + "," + cssPart("titleSection"))) scan(label.textContent);
            }
        }
        return verbs.size > 1 ? "conflict" : [...verbs][0] || "";
    }
    function readAction(row) {
        const boxes = all(row, COMMIT).filter(el => visible(el) && !el.closest(MENU));
        const candidates = boxes.length ? boxes : all(row, CONTROL).filter(el => visible(el) &&
            !el.matches(TRIGGER) && !el.closest(MENU + "," + cssPart("itemSection") + "," + cssPart("titleSection")));
        const actions = new Set();
        for (const el of candidates) {
            if (boxes.some(b => b !== el && b.contains(el))) continue;
            const verb = controlAction(el, row);
            if (verb) actions.add(verb);
        }
        return actions.size > 1 ? "conflict" : [...actions][0] || "";
    }
    function parseRules(labels) {
        const rules = { min: 0, max: 100, numeric: false, cap: false, types: new Set(), exact: "",
            typed: false, props: false, propName: "", badges: new Set(), unknown: [], conflict: false };
        function bound(value, lower) {
            rules.numeric = true;
            if (value < 0 || value > 100) rules.conflict = true;
            if (lower) rules.min = Math.max(rules.min, value);
            else { rules.max = Math.min(rules.max, value); rules.cap = true; }
        }
        for (const label of labels) {
            const s = norm(label);
            if (MOTIVES.has(s) || /^(?:motive\s*:|no (?:special )?(?:requirements|requests))/.test(s)) continue;
            if (/total destruction|complete destruction/.test(s)) { bound(100, true); continue; }
            if (/plant(?:ing)? evidence|evidence (?:required|requested)/.test(s)) {
                rules.props = true;
                const value = label.match(/(?:plant(?:ing)? evidence|evidence (?:required|requested))\s*[:(]\s*(.+?)(?:\)|$)/i);
                if (value) rules.propName = clean(value[1]).replace(/\s+(?:required|requested)$/i, "");
                continue;
            }
            if (/\bdamage\b|\bdestruction\b|%/.test(s)) {
                const values = Array.from(s.matchAll(/(\d+(?:\.\d+)?)\s*%/g), m => Number(m[1]));
                const range = s.match(/(\d+(?:\.\d+)?)\s*%?\s*(?:-|to|and)\s*(\d+(?:\.\d+)?)\s*%/);
                if (range) { bound(Number(range[1]), true); bound(Number(range[2]), false); continue; }
                if (values.length === 1 && /(?:more|greater) than|minimum|at least|over|above|≥/.test(s)) { bound(values[0], true); continue; }
                if (values.length === 1 && /(?:less|lower) than|maximum|at most|under|below|up to|≤/.test(s)) { bound(values[0], false); continue; }
            }
            if (/specific (?:accelerant|material)|(?:liquids?|solids?|gaseous|gas(?:es)?) (?:accelerants?|materials?|required|requested|only)|only (?:use )?(?:liquid|solid|gas)/.test(s)) {
                rules.typed = true;
                const group = groupOf(s);
                if (fuels.has(group)) rules.types.add(group);
                const item = Object.keys({ ...CARDS, ...ALIASES }).find(k => s.includes(k));
                if (item && fuels.has(CARDS[cardKey(item)][0])) {
                    if (rules.exact && rules.exact !== cardKey(item)) rules.conflict = true;
                    rules.exact = cardKey(item);
                }
                continue;
            }
            if (/insurance claim|accidental (?:cause|fire)|(?:high(?:ly)? )?suspicious(?: fire)?|high suspicion|high visibility|highly visible/.test(s)) {
                const badge = /visib/.test(s) ? "visibility" : /insurance/.test(s) ? "insurance" :
                    /accident/.test(s) ? "accidental" : "suspicious";
                rules.badges.add(badge);
                continue;
            }
            rules.unknown.push(label || "Unreadable request icon");
        }
        rules.conflict ||= rules.min > rules.max || rules.types.size > 1 ||
            (rules.badges.has("suspicious") && (rules.badges.has("insurance") || rules.badges.has("accidental")));
        return rules;
    }
    function readRow(row, cards = [], picker = null, chosen = null) {
        const icons = all(row, REQUEST);
        const requestBox = q(row, REQUESTS);
        const fallback = requestBox ? all(requestBox, '[role="img"]') : all(row, '[role="img"][aria-label]').filter(el =>
            MOTIVES.has(norm(aria(el))) || /requested|required|evidence|visibility|suspicio|damage range|total destruction|insurance claim/i.test(aria(el)));
        const available = icons.length ? icons : fallback;
        const displayed = available.filter(visible);
        const raw = displayed.length ? displayed : available;
        // Desktop and PDA may mount two presentations of one job.
        const labels = [...new Set(raw.map(el => aria(el) || clean(el.title)))];
        const meters = all(row, '[role="meter"][aria-label*="damage" i],[role="progressbar"][aria-label*="damage" i]');
        const meter = firstVisible(meters) || meters[0];
        const rawDamage = meter?.getAttribute("aria-valuenow") || meter?.getAttribute("aria-valuetext");
        const damage = rawDamage && /^\s*\d+(?:\.\d+)?%?\s*$/.test(rawDamage) ? parseFloat(rawDamage) : null;
        const fire = all(row, cssPart("fireMeter") + ',[role="img"][aria-label*="flame" i]');
        const flame = norm(aria(firstVisible(fire) || fire[0]));
        const count = flame.match(/\b([1-5])\s+flames?\b/);
        const rules = parseRules(labels);
        rules.areas = count ? Number(count[1]) : 1;
        const state = { labels, rules, readable: Boolean(raw.length || requestBox),
            damage: damage !== null && damage <= 100 ? damage : null, flame,
            action: "", source: "unresolved", picker: "" };
        state.context = [labels.join("|"), state.damage, flame].join("/");
        resolveAction(row, state, cards, picker, chosen);
        return state;
    }
    function groupKind(group) {
        const heading = q(group, cssPart("heading") + ',[role="heading"]');
        return groupOf(clean(heading?.textContent) || aria(group)) ||
            groupOf(clean(group?.className).replace(/___[^\s]+/g, ""));
    }
    function resolveAction(row, state, cards, picker, chosen) {
        const native = readAction(row);
        function set(verb, source) {
            state.action = verb;
            state.source = source;
        }
        const blocked = new Set();
        const ready = new Set(cards.filter(c => c.usable).map(c => c.kind));
        if (picker) {
            // The grey columns can remain mounted even if their individual
            // disabled buttons have no accessible name in a WebView.
            for (const group of all(picker, cssPart("group"))) {
                if (!visible(group)) continue;
                const kind = groupKind(group);
                if (kind && group.matches(cssPart("unusable") + "," + cssPart("disabled") + ',[aria-disabled="true"]')) blocked.add(kind);
            }
            for (const c of cards) if (!c.usable && (c.future || c.blocked) && !ready.has(c.kind)) blocked.add(c.kind);
            state.picker = cards.length + " named, enabled " + ([...ready].join("+") || "none") +
                ", inactive " + ([...blocked].join("+") || "none");
        }
        if (native === "conflict") return set("", "conflicting controls");
        if (!picker) {
            if (native) return set(native, "control");
            if (chosen?.action && chosen.context === state.context && chosen.mode === mode) return set(chosen.action, "selection");
            return;
        }
        if (native && !["place", "ignite", "stoke", "dampen"].includes(native)) return set(native, "control");
        const off = /\b(?:off|unlit|inactive|out|extinguished|not burning)\b/.test(state.flame);
        const live = !off && /\b(?:on|active|burning|low|medium|moderate|high|red|critical|extreme|maximum)\b/.test(state.flame);
        const material = [...ready].some(k => fuels.has(k));
        const tool = ready.has("igniter");
        const damp = ready.has("dampener");
        const prop = ready.has("evidence") || (state.rules.props &&
            questChoice(cards, state.rules, identity(row).key).card?.usable);
        // Keep explicit entry/exit prompts authoritative. Suppress a stale
        // material button during a transition to a visibly different stage.
        if ((["place", "ignite"].includes(native) && live && damp) ||
                (["stoke", "dampen"].includes(native) && off && state.damage === 0 && blocked.has("dampener"))) {
            return set("", "conflicting picker");
        }
        // Some PDA layouts set aria-disabled on the two tools without a
        // group class. Such a tool can be blue, never green, during Place.
        if ((!native || native === "place") && !live && !tool && !damp && state.damage === 0 &&
                material && blocked.has("igniter") && blocked.has("dampener")) {
            for (const c of cards) {
                if (c.kind === "igniter" && c.blocked && CARDS[c.key] && c.previewable) c.future = true;
            }
        }
        if (native) return set(native, "control");
        // Damage alone is insufficient. Demand corroboration from this picker.
        if ((tool && damp) || (damp && off) || (off && state.damage > 0) ||
                (tool && (live || state.damage > 0)) || (prop && (material || tool || damp || live))) {
            return set("", "conflicting picker");
        }
        if (prop && state.rules.props && !state.damage) return set("plant", "picker");
        if (damp && (live || state.damage > 0)) return set(material ? "stoke" : "dampen", "picker");
        if (live && material && !blocked.has("dampener")) return set("stoke", "picker");
        if (live || state.damage !== 0 || damp) return;
        if (tool && (off || blocked.has("dampener"))) return set("ignite", "picker");
        if (material && blocked.has("igniter") && (off || blocked.has("dampener"))) set("place", "picker");
    }
    function selectedAction(state, card) {
        if (state.action === "plant") return "plant";
        if (["place", "ignite"].includes(state.action)) {
            return card.kind === "igniter" ? "ignite" : fuels.has(card.kind) ? "place" : "";
        }
        if (liveStage(state)) return card.kind === "dampener" ? "dampen" : fuels.has(card.kind) ? "stoke" : "";
        return "";
    }
    function optionsFrom(menu) {
        const result = [];
        for (const el of all(menu, 'button,[role="option"]')) {
            if (!visible(el)) continue;
            const label = aria(el) || aria(q(el, "[aria-label]")) || clean(el.title) || clean(q(el, "img[alt]")?.alt);
            if (!label || /^(?:(?:item )?locked|unknown item|select item)\b/i.test(label)) continue;
            const name = clean(label.split(/(?:[\s,(]+\d[\d,.\s]*\s*(?:owned|available|in stock)\b|[\s,(]+(?:igniting|stoking|placing|spreading|dampening)\s+is\b|[\s,(]+(?:not owned|none owned|out of stock|recommended|requested|unavailable|locked|selected)\b)/i)[0]).replace(/[,;(]+$/, "");
            const key = cardKey(name);
            if (!key) continue;
            const group = el.closest(cssPart("group"));
            const kind = groupKind(group) || CARDS[key]?.[0] || "other";
            const quantityMatch = label.match(/(\d[\d,.\s]*)\s*(?:owned|available|in stock)\b/i);
            const quantity = quantityMatch ? Number(quantityMatch[1].replace(/[^\d]/g, "")) : null;
            const zero = quantity === 0 || /\b(?:not owned|none owned|out of stock|no (?:items? )?owned)\b/i.test(label);
            const locked = /\b(?:locked|unowned|not unlocked)\b/i.test(label) || Boolean(el.closest(cssPart("locked"))) ||
                Boolean(q(el, cssPart("locked") + "," + cssPart("lockIcon")));
            const phaseOnly = /unavailable (?:at|during|in) (?:this|the current) (?:stage|phase)/i.test(label) ||
                Boolean(el.closest(cssPart("unusable")));
            const disabled = el.matches(":disabled") || Boolean(el.closest('[aria-disabled="true"],' + cssPart("disabled"))) ||
                /\b(?:unavailable|disabled)\b/i.test(label);
            const hint = [label, ...all(el, '[aria-label],[title]').map(n => aria(n) || n.title)].join(" ");
            const requested = /\brequested\b/i.test(hint) && !/\bnot requested\b/i.test(hint);
            const recommended = /\brecommended\b/i.test(hint) && !/\bnot recommended\b/i.test(hint);
            result.push({ el, name, key, kind, quantity, requested, recommended,
                blocked: !zero && !locked && disabled,
                previewable: !el.matches(":disabled") && Boolean(el.closest('[aria-disabled="true"]')) &&
                    !/\b(?:disabled|unavailable|requires?|missing|insufficient)\b/i.test(label),
                usable: !zero && !locked && !phaseOnly && !disabled,
                future: !zero && !locked && phaseOnly });
        }
        return result;
    }

    function fitsFuel(card, rules) {
        if (!fuels.has(card.kind) || (rules.types.size && !rules.types.has(card.kind))) return false;
        if (rules.exact && card.key !== rules.exact) return false;
        return !rules.typed || rules.types.size > 0 || Boolean(rules.exact) || card.requested;
    }
    function matchesSpecialty(card, rules) {
        if (!rules.badges.size) return true;
        if (rules.badges.size === 1 && (card.recommended || (card.requested && !rules.typed))) return true;
        return [...rules.badges].every(badge => SPECIALTIES[badge].has(card.key));
    }
    function countsForVisibility(card, rules) {
        if (!card || !rules.badges.has("visibility")) return false;
        return SPECIALTIES.visibility.has(card.key) || (rules.badges.size === 1 &&
            (card.recommended || (card.requested && !rules.typed)));
    }
    function pick(cards, kind, rules, phase, preview = false) {
        let pool = cards.filter(c => (c.usable || (preview && c.future)) &&
            (kind === "fuel" ? fitsFuel(c, rules) : c.kind === kind));
        if (kind === "fuel") {
            // A named category admits every member. A lone "requested" marker
            // is authoritative when the row omits both the item and its group.
            const explicit = !rules.types.size && !rules.exact && cards.some(c => fuels.has(c.kind) && c.requested);
            const nativeHints = cards.some(c => fuels.has(c.kind) && c.recommended);
            pool = pool.filter(c => (!explicit || c.requested) && matchesSpecialty(c, rules));
            if (nativeHints && rules.badges.size === 1) pool = pool.filter(c => c.recommended || c.requested);
        }
        function priorities(c) {
            const stats = CARDS[c.key];
            const risk = stats ? stats[phase === "active" ? 2 : 1] : 4;
            const points = stats ? stats[3] : 0;
            // Rank by the chart across the number of game slots. This is a
            // comparison score, not a simulation of the server's damage meter.
            const spread = Math.min(1, (GAME_SPREAD[c.key] || 0) * (phase === "prep" ? 1.25 : 1));
            const score = points * (1 + (rules.areas - 1) * spread);
            const pointRank = rules.cap ? score : rules.min > 0 ? -score : 0;
            const common = [c.requested ? 0 : 1, c.recommended ? 0 : 1, c.usable ? 0 : 1];
            if (kind === "igniter" || kind === "dampener") {
                return common.concat(risk, c.key === "windproof lighter" ? 0 : 1);
            }
            return common.concat(mode === "safety" ? [risk, pointRank, -(c.quantity || 0)] :
                [pointRank, risk, -(c.quantity || 0)]);
        }
        return pool.map((card, index) => ({ card, index, rank: priorities(card) })).sort((a, b) => {
            for (let i = 0; i < a.rank.length; i++) if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i];
            return a.index - b.index;
        })[0]?.card || null;
    }
    const actionStep = (title, card = null) => ({ title, card });
    const plan = (now, next, reason) => ({ now, next, reason });
    const hold = (now, reason, next = "Recheck after Torn updates") => plan(actionStep(now), actionStep(next), reason);
    const named = (verb, card, conditional = "") => actionStep(verb + " " + card.name + conditional, card);
    const liveStage = state => ["stoke", "dampen"].includes(state.action);
    function questChoice(cards, rules, jobKey) {
        const target = rules.propName || QUEST_PROPS.get(jobKey) || "";
        const exact = target && cards.find(c => c.key === cardKey(target));
        const marked = cards.filter(c => !CARDS[c.key] && c.requested);
        if (!rules.propName && marked.length === 1) return { target: marked[0].name, card: marked[0] };
        return { target, card: exact || null };
    }
    function unmetFuel(rules) {
        if (rules.badges.size) return "No available tile matches the job's special request. Check stock and unlocks.";
        if (rules.typed) return "No usable inventory tile matches the requested material or category.";
        return "Every visible material is locked, empty, disabled, or unavailable for this action.";
    }
    function explain(card, suffix) {
        const src = card.requested ? "Torn marks this item as requested. " :
            card.recommended ? "Torn marks this item as recommended. " : "";
        return src + suffix;
    }

    function makePlan(state, cards, record, time) {
        const r = state.rules;
        const { action, damage } = state;
        if (action === "collect") return hold("Collect the reward", "Torn is offering Collect for this job.", "Job complete");
        if (action === "abandon") return hold("Review this job", "Torn is showing Abandon. Check the result before acting.");
        if (action === "inquire" || action === "breach") {
            return hold(action === "inquire" ? "Inquire about this job" : "Breach this job",
                "Torn is still on the entry step.", action === "inquire" ? "Breach when offered" : "Check the job's next action");
        }
        if (!state.readable || r.unknown.length || r.conflict) {
            return hold("Review the job request", r.conflict ? "The displayed requirements conflict." :
                r.unknown.length ? "Unrecognized request: " + r.unknown.join(", ") + "." : "The row's request icons are unavailable.");
        }
        if (r.numeric && damage === null) return hold("Check the damage meter", "This job has a numeric requirement, but its current percentage is unavailable.");
        if (r.cap && damage > r.max) return hold("Damage limit exceeded", "The meter is past this job's maximum. Further items cannot reverse its recorded damage.");
        if (record.pending) return hold("Check the result of " + record.pending.action.toUpperCase(),
            "Reopen the picker to verify stock, or check the native result. Selecting an item does not confirm its use.");
        if (action === "plant") {
            const prop = questChoice(cards, r, record.key);
            if (!prop.card?.usable) return hold(prop.target ? "Required quest item: " + prop.target : "Check Torn's required quest item",
                prop.target ? "Use the native Plant action if Torn has already equipped it. Otherwise check your stock." :
                    "The guide has no confirmed match for this story. Use Torn's explicitly requested item.");
            const starter = pick(cards, "fuel", r, "prep", true);
            return plan(named("Plant", prop.card), starter ? named("Then place", starter, " if offered") : actionStep("Open the material picker after Plant"), "This item matches the active quest.");
        }
        if (!["place", "ignite", "stoke", "dampen"].includes(action)) {
            return hold("Reopen the item picker", state.source.startsWith("conflicting") ?
                "The job controls disagree. Wait for Torn to finish updating." :
                "The action and available tiles are unclear. Check the job or copy the logs in Settings.", "Check the updated row");
        }
        const active = liveStage(state);
        const fuel = pick(cards, "fuel", r, active ? "active" : "prep");
        const tool = pick(cards, "igniter", r, "prep");
        const laterTool = tool || pick(cards, "igniter", r, "prep", true);
        const laterIgnite = laterTool ? named("Ignite with", laterTool, laterTool.future ? " when enabled" : "") :
            actionStep("Check Igniters after Place");
        // This is a Torn badge count, accumulated only from confirmed game actions.
        // Never infer a badge from a real-world material name.
        const visibility = r.badges.has("visibility");
        const badgeItem = card => countsForVisibility(card, r);
        if (!active) {
            const ready = Boolean(tool || action === "ignite");
            if (!ready && cards.some(c => c.kind === "igniter" && c.future)) record.seenStart = true;
            const needBadges = visibility && record.seenStart &&
                record.badgeCount + (badgeItem(tool) ? 1 : 0) < 4;
            // For an uncapped multi-slot minimum, Safety allows one extra
            // low-risk placement when its first use was verified on this row.
            const extraSlot = mode === "safety" && record.seenStart && r.areas > 1 &&
                r.min >= 75 && !r.cap && !r.badges.size && fuel?.kind === "liquid" &&
                record.placements === 1 && record.firstCard === fuel.key;
            if (ready && !needBadges && !extraSlot) {
                if (!tool) return hold("Check the Igniters column", "Torn is offering Ignite, but no currently usable tool is visible.");
                if (visibility && !record.seenStart) {
                    return hold("Verify earlier visibility uses", "This job was already underway. Check the four-use target before continuing.", "Recheck the current picker");
                }
                let next = actionStep("Read the updated meter");
                if (r.cap) {
                    const damp = pick(cards, "dampener", r, "active", true);
                    if (damp) next = named("Dampen with", damp, " only near " + r.max + "%");
                } else if (r.min > 0) {
                    const later = pick(cards, "fuel", r, "active");
                    if (later && (mode !== "safety" || CARDS[later.key]?.[2] < 3)) {
                        next = named("If progress stalls, check", later);
                    }
                }
                return plan(named("Ignite with", tool), next,
                    explain(tool, "Recheck the game meter after this action before spending more nerve."));
            }
            if (!fuel) return hold("Check available materials", unmetFuel(r));
            if (needBadges && ready && !badgeItem(fuel)) return hold("Check the game recommendation", unmetFuel(r));
            let next = laterIgnite;
            if (mode === "safety" && record.seenStart && record.placements === 0 && r.areas > 1 &&
                    r.min >= 75 && !r.cap && !r.badges.size && fuel.kind === "liquid" && fuel.quantity >= 2) {
                next = named("Place", fuel, " again if confirmed");
            }
            if (needBadges && record.badgeCount + 1 + (badgeItem(laterTool) ? 1 : 0) < 4) {
                const remaining = cards.map(c => c.key === fuel.key && c.quantity !== null && c.quantity <= 1 ? { ...c, usable: false } : c);
                const second = pick(remaining, "fuel", r, "prep");
                next = second ? named("Place", second, " after confirmation") : actionStep("Recheck marked stock after Place");
            }
            let reason = mode === "safety" ? "Safety favors a lower risk of a critical failure." :
                "Efficiency targets one placement before the next action.";
            if (extraSlot) reason = "Safety allows a second placement for this " + r.areas + "-area minimum.";
            if (needBadges) reason = "Confirmed visibility uses · " + record.badgeCount + " of 4.";
            return plan(named("Place", fuel), next, explain(fuel, reason));
        }
        if (damage === null) return hold("Read the live meter", "Torn has not supplied a readable damage percentage.");
        const damp = pick(cards, "dampener", r, "active");
        const margin = mode === "safety" ? Math.max(6, Math.min(12, 2 * record.lastGain)) :
            Math.max(2, Math.min(6, record.lastGain));
        const atCap = r.cap && r.max < 100 && damage >= Math.max(r.min, r.max - margin);
        const hot = /\b(?:red|critical|extreme|very high|maximum)\b/.test(state.flame);
        if (atCap) {
            if (!damp) return hold("Check the cap now", "The meter is close to " + r.max + "%. No usable dampener is visible.");
            if (mode === "safety" && hot && (CARDS[damp.key]?.[2] ?? 4) >= 3) {
                return hold("Review the risky cap action", "The meter is near its limit and the only visible choice has a high game risk.");
            }
            return plan(named("Dampen with", damp), actionStep("Recheck the damage meter"), "The meter is within " + margin +
                " points of the " + r.max + "% cap. This buffer is a heuristic.");
        }
        if (r.badges.size && !record.seenStart && (!r.numeric || (visibility && damage >= r.min))) {
            return hold("Check the outstanding badge", "Earlier uses and the hidden job score are unknown. Follow Torn's request before spending more nerve.");
        }
        if (visibility && record.seenStart && record.badgeCount < 4) {
            if (!fuel || (mode === "safety" && hot)) return hold("Check the outstanding badge", !fuel ? unmetFuel(r) : "The game intensity indicator is high.");
            return plan(named("Stoke with", fuel), actionStep("Recheck visibility"), explain(fuel, "Confirmed visibility uses · " + record.badgeCount + " of 4."));
        }
        if (damage >= r.min) {
            const next = r.cap && damp ? named("Dampen with", damp, " if the meter nears " + r.max + "%") : actionStep("Collect when offered");
            const why = r.cap ? "The damage is in range. Watch the remaining headroom." :
                "The visible damage requirement needs no further item. Collect when Torn offers it.";
            return plan(actionStep("Wait for Torn"), next, why);
        }
        if (!fuel) return hold("Check available materials", unmetFuel(r));
        if (mode === "safety" && (hot || (CARDS[fuel.key]?.[2] ?? 4) >= 3)) {
            return hold("Wait and reassess", hot ? "The game intensity indicator is high." : "The usable choices have a high or unknown game risk.");
        }
        const settleMs = mode === "safety" ? 6000 : 8500;
        if (time - record.changedAt < settleMs) {
            const p = plan(actionStep("Wait for the meter"), named("If progress stalls, use", fuel),
                "The meter is below " + r.min + "%. Give the current action time to register.");
            p.deadline = record.changedAt + settleMs;
            return p;
        }
        return plan(named("Stoke with", fuel), actionStep("Wait for the next meter reading"),
            explain(fuel, "The displayed percentage has held below " + r.min + "%. Recheck after one action."));
    }

    let root = null, ui = null, support = null, active = null, menu = null;
    let observedRow = null, observedMenu = null, frame = 0, deadlineTimer = 0, armedDeadline = 0;
    let routeActive = false, lastLogged = "", marked = new Map(), requireNewOpener = false;
    const records = new Map();
    const element = (tag, className, text) => {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    };
    const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    function createPanel() {
        const panel = element("section");
        panel.id = PANEL;
        panel.setAttribute("aria-label", "Arson Navigator");
        const heading = element("header", "twan-heading");
        const title = element("strong", "", "Arson Navigator");
        const modeLabel = element("span", "twan-mode");
        heading.append(title, modeLabel);
        const context = element("div", "twan-context");
        const requestLine = element("div", "twan-requests");
        const guidance = element("div", "twan-guidance");
        guidance.setAttribute("role", "status");
        guidance.setAttribute("aria-live", "polite");
        guidance.setAttribute("aria-atomic", "true");
        function step(number, label) {
            const line = element("div", "twan-line");
            const chip = element("b", "twan-chip twan-" + number, label);
            chip.id = PANEL + "-" + number;
            const value = element("span");
            line.append(chip, value);
            guidance.append(line);
            return value;
        }
        const current = step("now", "1  Now");
        const next = step("next", "2  Next");
        const why = element("p", "twan-why");
        const settings = element("details", "twan-settings");
        settings.addEventListener("toggle", positionNote);
        const summary = element("summary", "", "Settings");
        const controls = element("div", "twan-controls");
        const label = element("label", "", "Optimize for ");
        const select = element("select");
        select.setAttribute("aria-label", "Optimization mode");
        for (const [value, text] of [["safety", "Safety"], ["efficiency", "Efficiency"]]) {
            const option = element("option", "", text);
            option.value = value;
            select.append(option);
        }
        select.value = mode;
        select.addEventListener("change", () => saveMode(select.value));
        label.append(select);
        const help = element("p", "twan-help", "Safety favors lower critical-failure risk and warns earlier near a damage limit. Efficiency aims to spend less nerve.");
        const storage = element("p", "twan-help", storageStatus);
        storage.setAttribute("role", "status");
        const dbg = element("div", "twan-tools");
        const bug = element("button", "", "🪲");
        bug.type = "button"; bug.title = "Open debugger"; bug.setAttribute("aria-label", "Open debugger");
        bug.addEventListener("click", () => MyDebug.toggleView());
        const copy = element("button", "", "📋 Copy Logs to Clipboard");
        copy.type = "button";
        copy.addEventListener("click", function () { void MyDebug.copy(this); });
        dbg.append(bug, copy);
        const supportMount = element("div");
        controls.append(label, help, storage, dbg, supportMount);
        settings.append(summary, controls);
        panel.append(heading, context, requestLine, guidance, why, settings);
        const strip = element("div", "twan-picker-note");
        strip.id = PANEL + "-picker-note";
        const stripNow = element("span", "twan-preview-now");
        const stripNext = element("span", "twan-preview-next");
        strip.append(stripNow, stripNext);
        strip.hidden = true;
        strip.setAttribute("aria-hidden", "true");
        document.body.append(strip);
        return { panel, modeLabel, context, requestLine, current, next, why, select, settings, storage, supportMount, strip, stripNow, stripNext };
    }
    function attachPanel() {
        if (!root?.parentElement) return;
        ensureGuideStyles();
        if (!ui) ui = createPanel();
        if (!ui.panel.isConnected || ui.panel.parentElement !== root.parentElement) root.before(ui.panel);
        if (!ui.strip.isConnected) document.body.append(ui.strip);
        if (!support) support = new SupportModule({ containerId: PANEL + "-support",
            styleId: PANEL + "-support-css", mount: ui.supportMount });
    }
    function display(job, state, p) {
        ui.select.value = mode;
        setText(ui.modeLabel, mode === "safety" ? "Safety" : "Efficiency");
        setText(ui.context, job ? job.place + " · " + job.story : "Open a job’s + item picker.");
        const info = state ? state.labels.filter(Boolean) : [];
        if (state?.rules.areas > 1) info.push(state.rules.areas + " areas");
        if (state && state.damage !== null) info.push("Damage " + state.damage + "%");
        setText(ui.requestLine, info.join(" · "));
        ui.requestLine.hidden = !info.length;
        setText(ui.current, p.now.title);
        setText(ui.next, p.next.title);
        setText(ui.why, p.reason);
        if (menu) {
            setText(ui.stripNow, "1  " + p.now.title);
            setText(ui.stripNext, "2  " + p.next.title);
        }
        const key = [job?.key, mode, state?.action, state?.source, state?.picker, state?.flame, p.now.title, p.next.title, p.reason].join("|");
        if (key !== lastLogged && job) {
            debug("Guidance", { job: job.story, mode, action: state?.action, actionSource: state?.source,
                picker: state?.picker || "closed", flame: state?.flame || "unreadable", damage: state?.damage,
                requirements: state?.labels, current: p.now.title, next: p.next.title, reason: p.reason });
            lastLogged = key;
        }
    }
    function positionNote() {
        if (!ui) return;
        if (!menu || !visible(menu) || ui.settings.open) { ui.strip.hidden = true; return; }
        const strip = ui.strip;
        const box = menu.getBoundingClientRect();
        const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        const width = Math.min(Math.max(260, box.width), vw - 12);
        strip.style.width = width + "px";
        strip.hidden = false;
        const h = strip.offsetHeight;
        const below = vh - box.bottom;
        if (box.bottom < 0 || box.top > vh || (below < h + 6 && box.top < h + 6)) { strip.hidden = true; return; }
        strip.style.left = Math.round(Math.max(6, Math.min(box.left, vw - width - 6))) + "px";
        const trigger = active?.trigger?.getBoundingClientRect();
        const preferAbove = trigger && trigger.top >= box.bottom - 4;
        const above = (preferAbove && box.top >= h + 6) || below < h + 6;
        const top = above ? box.top - h - 4 : box.bottom + 4;
        if (trigger && trigger.bottom > top && trigger.top < top + h) { strip.hidden = true; return; }
        strip.style.top = Math.round(top) + "px";
    }
    function updateMarks(p) {
        const desired = new Map();
        if (p?.now.card?.el && p.now.card.usable) desired.set(p.now.card.el, "now");
        if (p?.next.card?.el) desired.set(p.next.card.el, desired.has(p.next.card.el) ? "both" : "next");
        for (const [el] of marked) {
            if (desired.has(el)) continue;
            el.removeAttribute("data-twan-step");
            describeStep(el, "");
        }
        for (const [el, step] of desired) {
            if (el.getAttribute("data-twan-step") !== step) el.setAttribute("data-twan-step", step);
            describeStep(el, step);
        }
        marked = desired;
    }
    function describeStep(el, step) {
        const ids = (el.getAttribute("aria-describedby") || "").split(/\s+/).filter(id =>
            id && id !== PANEL + "-now" && id !== PANEL + "-next");
        if (step === "now" || step === "both") ids.push(PANEL + "-now");
        if (step === "next" || step === "both") ids.push(PANEL + "-next");
        const text = ids.join(" ");
        if (text === (el.getAttribute("aria-describedby") || "")) return;
        if (text) el.setAttribute("aria-describedby", text);
        else el.removeAttribute("aria-describedby");
    }
    function newRecord(key) {
        if (records.size >= 30) records.delete(records.keys().next().value);
        const record = { key, damage: null, lastGain: 0, changedAt: performance.now(),
            seenStart: false, placements: 0, firstCard: "", badgeCount: 0, pending: null };
        records.set(key, record);
        return record;
    }
    function selectRow(row, trigger) {
        if (!row || (root && !root.contains(row))) return;
        const id = identity(row);
        if (!id.key) {
            clearSelection();
            requireNewOpener = true;
            debug("Job title unavailable", {}, "WARN");
            return;
        }
        if (active?.row === row && active.key === id.key) {
            if (trigger) active.trigger = trigger;
            return;
        }
        const previousPortal = menu && !menu.closest(ROW) ? menu : null;
        const oldFirst = previousPortal && q(previousPortal, "button");
        const oldLabels = previousPortal ? portalSignature(previousPortal) : "";
        // Keep verified progress only. A pending stock change must never be attributed across jobs.
        clearSelection();
        const record = records.get(id.key) || newRecord(id.key);
        record.damage = null;
        record.lastGain = 0;
        record.changedAt = performance.now();
        requireNewOpener = false;
        active = { ...id, row, trigger, record, chosen: null, lastPlan: null, previousPortal, oldFirst, oldLabels,
            snapshot: "", seenMenus: new Set(all(document, MENU).filter(visible)), lastIgniter: false };
        debug("Job selected", { place: id.place, story: id.story });
    }
    function clearSelection() {
        if (active) active.record.pending = null;
        clearDeadline();
        active = null; menu = null; lastLogged = "";
        updateMarks(null);
        watchDetails(null, null);
        if (ui) ui.strip.hidden = true;
    }
    function rebind() {
        if (!active) return;
        const live = active.row.isConnected && root?.contains(active.row);
        if (!live || identity(active.row).key !== active.key) {
            // A virtualized node can be recycled in place. Rebind only a unique exact job.
            const rows = all(root, ROW).filter(r => identity(r).key === active.key);
            if (rows.length !== 1) { clearSelection(); requireNewOpener = true; return; }
            active.row = rows[0];
            active.chosen = null;
            active.lastPlan = null;
            active.record.pending = null;
            active.trigger = null;
        }
        if (!active.trigger?.isConnected || !active.row.contains(active.trigger)) {
            active.trigger = firstVisible(all(active.row, TRIGGER));
        }
    }
    function portalSignature(el) {
        return all(el, "button").map(b => [aria(b), b.disabled, b.getAttribute("aria-disabled")].join(" ")).join("|");
    }
    function pickerFor(job) {
        const button = job.trigger;
        if (!button || button.getAttribute("aria-expanded") === "false") return null;
        const expanded = button.getAttribute("aria-expanded") === "true";
        for (const id of (button.getAttribute("aria-controls") || button.getAttribute("aria-owns") || "").split(/\s+/).filter(Boolean)) {
            const owned = document.getElementById(id);
            if (visible(owned)) {
                const picker = owned.matches(MENU) ? owned : q(owned, MENU);
                if (visible(picker)) return picker;
            }
        }
        const candidates = all(document, MENU).filter(visible);
        const inside = candidates.filter(p => p.closest(ROW) === job.row);
        if (inside.length === 1) return inside[0];
        const portals = candidates.filter(p => !p.closest(ROW));
        if (portals.length !== 1) {
            if (!portals.length) job.previousPortal = null;
            return null;
        }
        if (portals[0] === job.previousPortal && q(portals[0], "button") === job.oldFirst &&
                portalSignature(portals[0]) === job.oldLabels) return null;
        job.previousPortal = null;
        const triggers = all(root, TRIGGER).filter(b => visible(b) && b.getAttribute("aria-expanded") === "true");
        if (expanded && triggers.length === 1 && triggers[0] === button) return portals[0];
        // Some WebViews omit aria-expanded. Accept only a freshly opened unique portal.
        if (!button.hasAttribute("aria-expanded") && !triggers.length && !job.seenMenus.has(portals[0])) return portals[0];
        return null;
    }
    function nativeOutcome(row) {
        const anchor = row.closest(WRAPPER) || row;
        const box = q(anchor, cssPart("outcomeWrapper") + ",.crime-outcome");
        if (!box) return { text: "", result: "" };
        const text = clean(box.textContent).slice(0, 600);
        const flags = norm(aria(box) + " " + [...box.classList, ...all(box, "[class]").flatMap(n => Array.from(n.classList))].join(" ")).replace(/___[^\s]+/g, "");
        const result = /\b(?:fail(?:ed|ure)?|critical|unsuccessful|error)\b/i.test(flags + " " + text) ? "failure" :
            /\b(?:success|successful|succeeded)\b/i.test(flags) || /\byou (?:successfully )?(?:placed|planted|ignited|stoked|dampened)\b/i.test(text) ? "success" : "";
        return { text: result + "|" + text, result };
    }
    function reconcile(job, state, cards, isOpen, time) {
        const r = job.record;
        if (state.damage !== null && state.damage !== r.damage) {
            if (r.damage !== null && state.damage > r.damage) r.lastGain = state.damage - r.damage;
            r.damage = state.damage; r.changedAt = time;
        }
        const pending = r.pending;
        if (!pending) return;
        const now = nativeOutcome(job.row);
        const fresh = now.text !== pending.beforeOutcome ? now.result : "";
        const after = isOpen && cards.find(c => c.key === pending.card.key);
        const stockConfirmed = after && Number.isInteger(after.quantity) && Number.isInteger(pending.card.quantity) &&
            pending.card.quantity - after.quantity === 1;
        const advanced = (pending.action === "ignite" && liveStage(state)) ||
            (pending.action === "plant" && state.action === "place") ||
            (pending.action === "place" && !pending.hadIgniter && isOpen && cards.some(c => c.kind === "igniter" && c.usable));
        if (fresh === "failure" || fresh === "success" || stockConfirmed || advanced || state.action === "collect") {
            const ok = fresh !== "failure" && (fresh === "success" || stockConfirmed || advanced);
            if (ok && pending.action === "place") {
                if (r.placements === 0) r.firstCard = pending.card.key;
                r.placements++;
            }
            if (ok && pending.visibilityUse && ["place", "ignite", "stoke"].includes(pending.action)) r.badgeCount++;
            if (ok || fresh === "failure") r.changedAt = time;
            debug("Action result", { action: pending.action, item: pending.card.name, confirmed: !!ok, result: fresh || (advanced ? "stage changed" : stockConfirmed ? "stock changed" : "job ended") });
            r.pending = null; job.chosen = null; job.lastPlan = null;
        } else if (isOpen && job.openSequence > pending.openSequence && cards.length) {
            if (!after || after.quantity === null || after.quantity !== pending.card.quantity) r.seenStart = false;
            // A retry is a user's decision. Equal stock is never counted as a success.
            r.pending = null; job.chosen = null;
            debug("Picker reopened with no confirmed consumption", { action: pending.action });
        }
    }
    function clearDeadline() {
        if (deadlineTimer) clearTimeout(deadlineTimer);
        deadlineTimer = 0; armedDeadline = 0;
    }
    function armDeadline(deadline) {
        if (!deadline) { clearDeadline(); return; }
        if (armedDeadline === deadline) return;
        clearDeadline();
        armedDeadline = deadline;
        // One-shot deadline for a meter already on screen. DOM discovery is observer-driven.
        deadlineTimer = setTimeout(() => { deadlineTimer = 0; armedDeadline = 0; schedule(); },
            Math.max(1, Math.ceil(deadline - performance.now())));
    }
    function currentRoot() {
        const exact = all(document, '.arson-root,[data-crime="arson"],' + cssPart("arsonRoot"));
        if (exact.length) return firstVisible(exact) || exact.find(el => !el.closest("[hidden],[inert]")) || null;
        // Allow a renamed root only when both the visible crime heading and job UI agree.
        const candidates = all(document, cssPart("currentCrime") + ",.crime-root");
        return candidates.find(el => visible(el) && all(el, 'h1,h2,h3,h4,' + cssPart("titleBar")).some(h =>
            /^arson$/i.test(clean(h.textContent))) && q(el, TRIGGER) && q(el, REQUEST)) || null;
    }
    function refresh() {
        if (!onArson() || !document.body) { leave(); return; }
        if (!root?.isConnected) root = currentRoot();
        if (!root) {
            if (active) clearSelection();
            if (ui) { ui.panel.remove(); ui.strip.hidden = true; }
            return;
        }
        routeActive = true;
        attachPanel();
        rebind();
        if (!active && !requireNewOpener) {
            const opened = all(root, TRIGGER).filter(b => visible(b) && b.getAttribute("aria-expanded") === "true");
            if (opened.length === 1) selectRow(opened[0].closest(ROW), opened[0]);
        }
        if (!active) {
            const idle = requireNewOpener ? hold("Reopen the job picker", "Torn replaced the selected job or its title is unavailable.") :
                hold("Select a job", "Green marks the current item. Blue previews the next one.", "Read the numbered preview");
            display(null, null, idle);
            return;
        }
        const job = active;
        const previousMenu = menu;
        menu = pickerFor(job);
        if (menu && previousMenu !== menu) job.openSequence = (job.openSequence || 0) + 1;
        watchDetails(job.row.closest(WRAPPER) || job.row, menu);
        const cards = menu ? optionsFrom(menu) : [];
        const state = readRow(job.row, cards, menu, job.chosen);
        const time = performance.now();
        reconcile(job, state, cards, Boolean(menu), time);
        if (menu) job.lastIgniter = cards.some(c => c.kind === "igniter" && c.usable);
        const signature = [mode, state.action, state.labels.join("|"), state.damage, state.flame].join("/");
        let p;
        if (menu) {
            p = makePlan(state, cards, job.record, time);
            // Cached text is only for the brief interval between selecting and committing.
            // Never keep a detached React button as a future click or decoration target.
            job.lastPlan = { now: { title: p.now.title, key: p.now.card?.key },
                next: { title: p.next.title }, reason: p.reason };
            job.snapshot = signature;
        } else if (["collect", "inquire", "breach", "abandon"].includes(state.action) ||
                (state.action === "plant" && !job.chosen) || job.record.pending ||
                (state.rules.cap && state.damage !== null && state.damage > state.rules.max)) {
            p = makePlan(state, [], job.record, time);
        } else if (job.chosen && job.chosen.mode === mode && state.action && job.chosen.action === state.action &&
                (job.lastPlan?.now.key && job.chosen.key === job.lastPlan.now.key) && job.chosen.context === state.context) {
            p = plan(actionStep("Confirm " + state.action.toUpperCase() + " with " + job.chosen.name),
                actionStep(job.lastPlan?.next.title || "Recheck after the action"), "Torn will use the selected item when you press its action button.");
        } else if (job.chosen) {
            p = hold("Review " + job.chosen.name + " before confirming", "The selection or current job state differs from the last recommendation. Reopen the picker.");
        } else if (job.lastPlan && signature === job.snapshot) {
            p = plan(actionStep(job.lastPlan.now.title), actionStep(job.lastPlan.next.title), job.lastPlan.reason);
        } else {
            p = hold("Open the item picker", "Read current stock and eligible items for this job.", "Follow the numbered tiles");
        }
        display(job, state, p);
        updateMarks(menu ? p : null);
        armDeadline(menu && p.deadline);
        positionNote();
    }
    function schedule() {
        if (frame) return;
        const run = () => {
            frame = 0;
            try { refresh(); }
            catch (error) {
                updateMarks(null);
                if (ui) {
                    ui.strip.hidden = true;
                    setText(ui.current, "Could not read the current job");
                    setText(ui.next, "Reopen the picker");
                    setText(ui.why, "Settings contains the diagnostic log.");
                }
                debug("Render failed", { message: String(error?.message || error) }, "ERROR");
            }
        };
        if (typeof requestAnimationFrame === "function") frame = requestAnimationFrame(run);
        else { frame = -1; Promise.resolve().then(run); }
    }
    function handleClick(event) {
        if (!onArson() || !root || !event.target?.closest || event.target.closest("#" + PANEL)) return;
        const el = event.target;
        const button = el.closest(CONTROL + ",[role=option]");
        const opener = button?.closest(TRIGGER);
        if (opener && !opener.closest(MENU)) {
            const row = opener.closest(ROW);
            if (row) { selectRow(row, opener); schedule(); }
            return;
        }
        const popup = button?.closest(MENU);
        if (popup && active && pickerFor(active) === popup) {
            const cards = optionsFrom(popup);
            const card = cards.find(c => c.el === button);
            if (card?.usable) {
                const state = readRow(active.row, cards, popup);
                const { el: optionNode, ...data } = card;
                active.chosen = { ...data, mode, action: selectedAction(state, card), context: state.context };
                debug("Item selected", { job: active.story, item: card.name, expected: active.lastPlan?.now.key === card.key });
            }
            schedule();
            return;
        }
        const row = el.closest(ROW);
        if (!row || !root.contains(row)) return;
        if (!button || button.matches(":disabled") || button.closest('[aria-disabled="true"]')) return;
        const clicked = controlAction(button, row);
        if (!el.closest(COMMIT) && !clicked) return;
        if (!active || active.row !== row) selectRow(row, firstVisible(all(row, TRIGGER)));
        if (!active) return;
        const state = readRow(row, [], null, active.chosen);
        if (clicked && clicked !== state.action) return;
        if (state.action === "collect") records.delete(active.key);
        if (active.chosen && state.action && active.chosen.action === state.action && active.chosen.context === state.context) {
            active.record.pending = { action: state.action, card: active.chosen, hadIgniter: active.lastIgniter,
                beforeOutcome: nativeOutcome(row).text, openSequence: active.openSequence || 0,
                visibilityUse: countsForVisibility(active.chosen, state.rules) };
            debug("Native action attempted", { action: state.action, item: active.chosen.name });
            active.chosen = null;
        }
        schedule();
    }
    const detailObserver = new MutationObserver(schedule);
    const layoutObserver = typeof ResizeObserver === "function" ? new ResizeObserver(positionNote) : null;
    function watchDetails(row, picker) {
        if (row === observedRow && picker === observedMenu) return;
        detailObserver.disconnect();
        layoutObserver?.disconnect();
        observedRow = row; observedMenu = picker;
        const cfg = { childList: true, subtree: true, characterData: true, attributes: true,
            attributeFilter: ["class", "role", "hidden", "disabled", "aria-disabled", "aria-expanded",
                "aria-controls", "aria-owns", "aria-label", "aria-selected", "aria-pressed", "aria-valuenow", "aria-valuetext",
                "aria-labelledby", "title", "alt", "data-action", "data-testid", "data-label", "value", "id"] };
        if (row) detailObserver.observe(row, cfg);
        if (picker && !row?.contains(picker)) detailObserver.observe(picker, cfg);
        if (picker && layoutObserver) {
            layoutObserver.observe(picker);
            layoutObserver.observe(ui.panel);
        }
    }
    const boundary = new MutationObserver(mutations => {
        if (!onArson()) { if (routeActive || ui) schedule(); return; }
        if (!root?.isConnected || !ui?.panel.isConnected || (active && !active.row.isConnected)) { schedule(); return; }
        for (const m of mutations) {
            if (m.target === ui.strip || ui.panel.contains(m.target) || observedRow?.contains(m.target) || menu?.contains(m.target)) continue;
            if (m.type === "attributes") {
                if (m.target.matches(TRIGGER) || (active && m.target.matches(MENU))) { schedule(); return; }
                continue;
            }
            for (const node of [...m.addedNodes, ...m.removedNodes]) {
                if (node.nodeType !== 1) continue;
                if (node === ui.panel || node === root || node === menu || node.matches(MENU) || q(node, MENU) ||
                    (active && node.contains(active.row))) { schedule(); return; }
            }
        }
    });
    function leave() {
        if (!routeActive && !ui && !active) return;
        clearSelection();
        records.clear();
        support?.destroy(); support = null;
        ui?.panel.remove(); ui?.strip.remove();
        ui = null; root = null; routeActive = false; requireNewOpener = false;
        // Close any open inspector and release its watchers on navigation out of Arson.
        MyDebug.stopInspection();
        const openConsole = all(document, 'section[id^="tw-debug-"]:not([hidden])').find(el =>
            aria(el) === "Debug console: " + GM_info.script.name);
        if (openConsole) MyDebug.toggleView();
    }
    function start() {
        if (window.top !== window.self) return;
        boundary.observe(document.documentElement, { childList: true, subtree: true, attributes: true,
            attributeFilter: ["aria-expanded", "hidden"] });
        document.addEventListener("click", handleClick, true);
        for (const name of ["hashchange", "popstate", "pageshow"]) window.addEventListener(name, schedule);
        window.navigation?.addEventListener("currententrychange", schedule);
        window.addEventListener("resize", () => { if (onArson()) schedule(); }, { passive: true });
        document.addEventListener("scroll", () => { if (menu) positionNote(); }, { passive: true, capture: true });
        document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(); });
        window.addEventListener("pagehide", leave);
        debug("Started", { version: "1.0.5", networkRequests: 0 });
        void loadMode();
        schedule();
    }

    function ensureGuideStyles() {
        if (document.getElementById(PANEL + "-css")) return;
        const node = document.createElement("style");
        node.id = PANEL + "-css";
        node.textContent = `
#tw-arson-navigator {
    box-sizing: border-box; width: 100%; max-width: 100%; margin: 6px 0 10px; padding: 10px 12px;
    border: 1px solid #465061; border-radius: 6px; background: #19212c; color: #edf1f6;
    font: 13px/1.42 system-ui, sans-serif; text-align: left; overflow-wrap: anywhere;
}
#tw-arson-navigator [hidden], #tw-arson-navigator-picker-note[hidden] { display: none !important; }
#tw-arson-navigator .twan-heading, #tw-arson-navigator .twan-line, #tw-arson-navigator .twan-tools {
    display: flex; align-items: baseline; gap: 8px;
}
#tw-arson-navigator .twan-heading { align-items: center; justify-content: space-between; }
#tw-arson-navigator .twan-heading strong { font-size: 15px; }
#tw-arson-navigator .twan-mode { color: #bbd6f0; font-size: 12px; }
#tw-arson-navigator .twan-context { font-weight: 600; margin-top: 3px; }
#tw-arson-navigator .twan-requests, #tw-arson-navigator .twan-why, #tw-arson-navigator .twan-help {
    color: #c4cfdd; font-size: 12px;
}
#tw-arson-navigator .twan-guidance { display: grid; gap: 4px; margin-top: 7px; }
#tw-arson-navigator .twan-chip { flex: 0 0 53px; border-radius: 4px; text-align: center; font-size: 11px; }
#tw-arson-navigator .twan-now { color: #052b15; background: #71efa1; }
#tw-arson-navigator .twan-next { color: #05233c; background: #83cdff; }
#tw-arson-navigator .twan-why, #tw-arson-navigator .twan-help { margin: 6px 0; }
#tw-arson-navigator summary { cursor: pointer; color: #a9ddff; padding: 6px 0; display: list-item; }
#tw-arson-navigator .twan-controls { padding-top: 3px; border-top: 1px solid #3e4c5c; }
#tw-arson-navigator .twan-tools { flex-wrap: wrap; align-items: center; margin: 6px 0; }
#tw-arson-navigator select, #tw-arson-navigator button {
    min-height: 36px; border: 1px solid #627288; border-radius: 5px; padding: 4px 9px;
    font: inherit; color: #f0f5fa; background: #253342; cursor: pointer; touch-action: manipulation;
}
#tw-arson-navigator :focus-visible { outline: 2px solid #99deff; outline-offset: 2px; }
#tw-arson-navigator-picker-note {
    box-sizing: border-box; position: fixed; z-index: 2147483001; pointer-events: none;
    background: #19212c; color: #f6f9fc; border: 1px solid #77869c; padding: 4px 7px;
    box-shadow: 0 2px 6px #0006; border-radius: 4px; font: 600 12px/1.35 system-ui, sans-serif;
    text-align: center; overflow-wrap: anywhere; display: flex; gap: 10px;
    justify-content: space-around; align-items: center;
}
#tw-arson-navigator-picker-note .twan-preview-now { color: #8cf5b3; }
#tw-arson-navigator-picker-note .twan-preview-next { color: #9bd8ff; }
#tw-arson-navigator-picker-note span { flex: 1 1 50%; min-width: 0;
}
[data-twan-step] { position: relative !important; overflow: visible !important; border-radius: 4px !important; }
[data-twan-step="now"], [data-twan-step="both"] {
    outline: 3px solid #27cf6a !important; outline-offset: -2px !important; background-color: #144d2e !important;
    box-shadow: inset 0 0 0 3px #27cf6a, 0 0 0 1px #124522 !important;
}
[data-twan-step="next"] {
    outline: 2px dashed #168bda !important; outline-offset: -1px !important; background-color: #204a67 !important;
    box-shadow: 0 0 0 1px #113550 !important;
}
[data-twan-step="both"] { box-shadow: inset 0 0 0 3px #27cf6a, 0 0 0 2px #168bda !important; }
[data-twan-step]::after {
    position: absolute !important; left: -3px !important; top: -4px !important; right: auto !important; bottom: auto !important;
    z-index: 4; min-width: 13px; height: 13px; padding: 0 2px; border: 1px solid #142229;
    border-radius: 4px; color: #071b12; background: #71efa1; font: bold 10px/13px system-ui, sans-serif;
    text-align: center; opacity: 1 !important; pointer-events: none; content: "1" !important;
}
[data-twan-step="next"]::after { content: "2" !important; color: #03233b; background: #83cdff; }
[data-twan-step="both"]::after { content: "1·2" !important; background: linear-gradient(100deg,#71efa1 45%,#83cdff 55%); }
@media (max-width: 580px) {
    #tw-arson-navigator { padding: 8px; }
    #tw-arson-navigator select, #tw-arson-navigator button { min-height: 42px; }
}
`;
        (document.head || document.documentElement).appendChild(node);
    }

/*
 * Donation UI Module
 * Version 1.4
 *
 * Reusable support/donation UI for Torn.com userscripts.
 *
 * Features:
 *   - Animated Buy Me a Coffee button
 *   - Animated coffee cup with squash-and-stretch movement
 *   - Animated steam
 *   - Animated coffee fill
 *   - Hover-to-fill coffee effect
 *   - Periodic diagonal button gleam
 *   - Animated liquid-style label transition
 *   - Torn Xanax-tip button
 *   - MutationObserver persistence against Torn/React DOM changes
 *   - TornPDA/mobile-compatible DOM implementation
 *   - Reduced-motion accessibility support
 *
 * License: BSD-3-Clause
 *
 * Copyright (c) 2026 ShavedW00kie
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice,
 *    this list of conditions and the following disclaimer.
 *
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 *
 * 3. Neither the name of the copyright holder nor the names of its
 *    contributors may be used to endorse or promote products derived from
 *    this software without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
 * "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
 * LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
 * A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
 * HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
 * SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
 * LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
 * DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
 * THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
 * (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */



    /* ============================================================
     * CONFIGURATION
     * ============================================================ */

    const DEFAULT_CONFIG = Object.freeze({
        bmcId: "bittick1c",
        tornUserId: "2954173",

        containerId: "thawookie-support-module",
        styleId: "thawookie-support-module-style"
    });

    /*
     * Unique counter used for SVG clipPath IDs.
     *
     * SVG IDs are document-global. If multiple instances of this
     * module are ever created, sharing a clipPath ID can cause one
     * SVG to reference another SVG's clipping path.
     */
    let coffeeInstanceCount = 0;

    /* ============================================================
     * SUPPORT MODULE
     * ============================================================ */

    class SupportModule {
        constructor(config = {}) {
            this.config = {
                ...DEFAULT_CONFIG,
                ...config
            };

            this.observer = null;
            this.observerAttached = false;
            this.isInjecting = false;
            this.destroyed = false;

            this.init();
        }

        /* ========================================================
         * INITIALIZATION
         * ======================================================== */

        init() {
            if (this.destroyed) {
                return;
            }

            if (!this.getBody()) {
                if (document.readyState === "loading") {
                    document.addEventListener(
                        "DOMContentLoaded",
                        () => this.init(),
                        { once: true }
                    );
                }

                return;
            }

            this.injectStyles();
            this.injectUI();
            this.attachObserver();
        }

        /* ========================================================
         * DOM HELPERS
         * ======================================================== */

        getBody() {
            return this.config.mount || null;
        }

        getContainer() {
            return document.getElementById(
                this.config.containerId
            );
        }

        isContainerConnected() {
            const container = this.getContainer();

            return Boolean(
                container &&
                container.isConnected
            );
        }

        /* ========================================================
         * STYLE INJECTION
         * ======================================================== */

        injectStyles() {
            if (this.destroyed) {
                return;
            }

            if (document.getElementById(this.config.styleId)) {
                return;
            }

            const styles = `
                /* =================================================
                 * DONATION CONTAINER
                 * ================================================= */

                #${this.config.containerId} {
                    position: static;
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr));
                    gap: 10px;
                    font-family: Arial, sans-serif;
                    box-sizing: border-box;
                    touch-action: manipulation;
                }

                /* =================================================
                 * GENERIC SUPPORT BUTTON
                 * ================================================= */

                #${this.config.containerId} .tw-support-btn {
                    box-sizing: border-box;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    min-height: 40px;
                    padding: 10px 15px;
                    border-radius: 8px;
                    font-size: 13px;
                    font-weight: bold;
                    line-height: 1.2;
                    text-align: center;
                    text-decoration: none !important;
                    cursor: pointer;
                    user-select: none;
                    -webkit-tap-highlight-color: transparent;
                    touch-action: manipulation;
                }

                #${this.config.containerId} .tw-support-btn:focus-visible {
                    outline: 2px solid #ffffff;
                    outline-offset: 2px;
                }

                /* =================================================
                 * BUY ME A COFFEE BUTTON
                 *
                 * Visual design ported from the supplied animated
                 * coffee-button implementation:
                 *
                 *   #FFDD00 yellow
                 *   black foreground
                 *   6px radius
                 *   6px 12px compact padding
                 *   11px / 600 typography
                 *   animated glare
                 *   animated cup
                 * ================================================= */

                #${this.config.containerId} .tw-bmc {
                    position: relative;
                    overflow: hidden;
                    isolation: isolate;

                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;

                    width: 100%;
                    min-width: 170px;
                    min-height: 40px;

                    padding: 6px 12px;

                    background: #FFDD00;
                    color: #000000 !important;

                    border: 1px solid #FFDD00;
                    border-radius: 6px;

                    font-size: 11px;
                    font-weight: 600;
                    line-height: 1.2;

                    text-decoration: none !important;

                    box-sizing: border-box;

                    transition:
                        opacity 0.15s ease,
                        transform 0.15s ease;
                }

                /*
                 * Keep all actual button contents above the
                 * animated specular highlight.
                 */
                #${this.config.containerId} .tw-bmc > * {
                    position: relative;
                    z-index: 1;
                }

                /*
                 * Subtle interaction feedback.
                 *
                 * Hover is deliberately opacity-based rather than
                 * relying on desktop-only behavior for functionality.
                 * The button remains fully usable through touch.
                 */
                #${this.config.containerId} .tw-bmc:hover {
                    opacity: 0.9;
                }

                #${this.config.containerId} .tw-bmc:active {
                    transform: scale(0.97);
                }

                /* =================================================
                 * COFFEE CUP - SQUASH & STRETCH
                 * ================================================= */

                @keyframes tw-coffee-cup-hop {
                    0% {
                        transform:
                            translateY(0)
                            scale(1, 1);
                    }

                    18% {
                        transform:
                            translateY(0.5px)
                            scale(1.08, 0.9);
                    }

                    32% {
                        transform:
                            translateY(-2px)
                            scale(0.94, 1.08);
                    }

                    50% {
                        transform:
                            translateY(-3px)
                            scale(1, 1);
                    }

                    68% {
                        transform:
                            translateY(0)
                            scale(1.1, 0.88);
                    }

                    84% {
                        transform:
                            translateY(0)
                            scale(0.97, 1.03);
                    }

                    100% {
                        transform:
                            translateY(0)
                            scale(1, 1);
                    }
                }

                #${this.config.containerId} .tw-coffee-cup {
                    position: relative;
                    display: inline-flex;
                    flex-shrink: 0;

                    transform-origin: 50% 100%;

                    animation:
                        tw-coffee-cup-hop
                        2.4s
                        cubic-bezier(0.4, 0, 0.5, 1)
                        infinite;
                }

                /*
                 * Cup outline remains above the steam.
                 */
                #${this.config.containerId} .tw-coffee-cup > svg {
                    position: relative;
                    z-index: 1;
                    display: block;
                }

                /* =================================================
                 * STEAM
                 * ================================================= */

                #${this.config.containerId} .tw-coffee-cup::before,
                #${this.config.containerId} .tw-coffee-cup::after {
                    content: "";

                    position: absolute;

                    bottom: 74%;

                    width: 2px;
                    height: 4px;

                    border-radius: 999px;

                    background:
                        linear-gradient(
                            to top,
                            rgba(90, 58, 36, 0.5),
                            rgba(90, 58, 36, 0)
                        );

                    opacity: 0;

                    pointer-events: none;

                    will-change:
                        transform,
                        opacity;
                }

                #${this.config.containerId} .tw-coffee-cup::before {
                    left: 27%;

                    animation:
                        tw-coffee-steam
                        2.8s
                        ease-out
                        infinite;
                }

                #${this.config.containerId} .tw-coffee-cup::after {
                    left: 45%;

                    animation:
                        tw-coffee-steam
                        2.8s
                        ease-out
                        infinite;

                    animation-delay: -1.4s;
                }

                @keyframes tw-coffee-steam {
                    0% {
                        opacity: 0;

                        transform:
                            translateY(2px)
                            scale(0.6, 0.5)
                            skewX(0deg);
                    }

                    30% {
                        opacity: 0.7;

                        transform:
                            translateY(0)
                            scale(1, 0.9)
                            skewX(4deg);
                    }

                    65% {
                        opacity: 0.4;

                        transform:
                            translateY(-3px)
                            scale(0.85, 1.2)
                            skewX(-5deg);
                    }

                    100% {
                        opacity: 0;

                        transform:
                            translateY(-5px)
                            scale(0.5, 1.5)
                            skewX(6deg);
                    }
                }

                /* =================================================
                 * COFFEE FILL
                 * ================================================= */

                #${this.config.containerId} .tw-coffee-fill {
                    transform: scaleY(0.15);
                    transform-origin: 50% 100%;

                    animation:
                        tw-coffee-refill
                        7s
                        cubic-bezier(0.45, 0, 0.55, 1)
                        infinite;
                }

                @keyframes tw-coffee-refill {
                    0% {
                        transform: scaleY(0.15);
                    }

                    30% {
                        transform: scaleY(0.95);
                    }

                    55% {
                        transform: scaleY(0.75);
                    }

                    80% {
                        transform: scaleY(0.3);
                    }

                    100% {
                        transform: scaleY(0.15);
                    }
                }

                /*
                 * Hover overrides the normal coffee cycle and fills
                 * the cup completely.
                 */
                #${this.config.containerId}
                .tw-bmc:hover
                .tw-coffee-fill {
                    animation:
                        tw-coffee-fill-to-full
                        0.45s
                        cubic-bezier(0.4, 0, 0.2, 1)
                        forwards;
                }

                @keyframes tw-coffee-fill-to-full {
                    to {
                        transform: scaleY(1);
                    }
                }

                /* =================================================
                 * SPECULAR GLEAM
                 * ================================================= */

                /*
                 * A soft diagonal highlight sweeps across the
                 * yellow button every five seconds.
                 */
                #${this.config.containerId} .tw-bmc::after {
                    content: "";

                    position: absolute;

                    top: 0;
                    bottom: 0;
                    left: -60%;

                    width: 45%;

                    pointer-events: none;

                    background:
                        linear-gradient(
                            100deg,
                            transparent 0%,
                            rgba(255, 255, 255, 0.15) 35%,
                            rgba(255, 255, 255, 0.75) 50%,
                            rgba(255, 255, 255, 0.15) 65%,
                            transparent 100%
                        );

                    transform: skewX(-18deg);

                    will-change: transform;

                    animation:
                        tw-coffee-glare
                        5s
                        cubic-bezier(0.5, 0, 0.5, 1)
                        infinite;
                }

                @keyframes tw-coffee-glare {
                    0% {
                        transform:
                            translateX(0)
                            skewX(-18deg);
                    }

                    22%,
                    100% {
                        transform:
                            translateX(400%)
                            skewX(-18deg);
                    }
                }

                /* =================================================
                 * LIQUID LABEL TRANSITION
                 * ================================================= */

                #${this.config.containerId} .tw-coffee-label {
                    display: grid;
                    align-items: center;
                    justify-items: center;

                    min-width: 0;
                }

                #${this.config.containerId} .tw-coffee-label > span {
                    grid-area: 1 / 1;

                    white-space: nowrap;

                    transform-origin: 50% 50%;

                    will-change:
                        opacity,
                        transform,
                        filter;

                    animation:
                        tw-coffee-label-drip
                        7s
                        cubic-bezier(0.65, 0, 0.35, 1)
                        infinite;
                }

                /*
                 * The second label is exactly 50% out of phase,
                 * creating the alternating liquid transition.
                 */
                #${this.config.containerId}
                .tw-coffee-label
                > span:nth-child(2) {
                    animation-delay: -3.5s;
                }

                @keyframes tw-coffee-label-drip {
                    0%,
                    34% {
                        opacity: 1;

                        transform:
                            translateY(0)
                            scale(1, 1);

                        filter: blur(0);
                    }

                    38% {
                        opacity: 0.5;

                        transform:
                            translateY(2px)
                            scale(0.94, 1.08);

                        filter: blur(1.2px);
                    }

                    42% {
                        opacity: 0;

                        transform:
                            translateY(9px)
                            scale(1.06, 0.5);

                        filter: blur(4px);
                    }

                    42.01%,
                    92% {
                        opacity: 0;

                        transform:
                            translateY(-9px)
                            scale(1.06, 0.5);

                        filter: blur(4px);
                    }

                    96% {
                        opacity: 1;

                        transform:
                            translateY(1px)
                            scale(1.05, 0.9);

                        filter: blur(0);
                    }

                    98% {
                        opacity: 1;

                        transform:
                            translateY(0)
                            scale(0.99, 1.03);

                        filter: blur(0);
                    }

                    100% {
                        opacity: 1;

                        transform:
                            translateY(0)
                            scale(1, 1);

                        filter: blur(0);
                    }
                }

                /* =================================================
                 * TORN TIP BUTTON
                 * ================================================= */

                #${this.config.containerId} .tw-torn-tip {
                    background-color: #8ab63d;
                    color: #ffffff !important;

                    border: 1px solid #6a8c2f;

                    box-shadow:
                        0 4px 6px rgba(0, 0, 0, 0.3);

                    transition:
                        transform 0.2s ease,
                        background-color 0.2s ease;
                }

                #${this.config.containerId} .tw-torn-tip:active {
                    transform: scale(0.95);
                }

                /* =================================================
                 * REDUCED MOTION
                 * ================================================= */

                @media (prefers-reduced-motion: reduce) {
                    #${this.config.containerId}
                    .tw-coffee-cup {
                        animation: none;
                    }

                    #${this.config.containerId}
                    .tw-coffee-cup::before,
                    #${this.config.containerId}
                    .tw-coffee-cup::after {
                        animation: none;
                        opacity: 0;
                    }

                    #${this.config.containerId}
                    .tw-coffee-fill {
                        animation: none;
                        transform: scaleY(0.8);
                    }

                    #${this.config.containerId}
                    .tw-coffee-label > span {
                        animation: none;
                        opacity: 0;
                        filter: none;
                        transform: none;
                    }

                    #${this.config.containerId}
                    .tw-coffee-label
                    > span:nth-child(2) {
                        opacity: 1;
                    }

                    #${this.config.containerId}
                    .tw-bmc::after {
                        animation: none;
                        opacity: 0;
                    }
                }

                /* =================================================
                 * MOBILE / TORN PDA
                 * ================================================= */

                @media (max-width: 480px) {
                    #${this.config.containerId} {
                        grid-template-columns: 1fr;

                        width: auto;
                    }

                    #${this.config.containerId}
                    .tw-support-btn {
                        width: 100%;
                    }

                    #${this.config.containerId}
                    .tw-bmc {
                        min-width: 0;
                    }
                }
            `;

            /*
             * Preferred Tampermonkey path.
             *
             * Some restricted WebViews can expose GM_addStyle but
             * still throw when it is called. Fall back safely.
             */
            if (typeof GM_addStyle === "function") {
                try {
                    const insertedStyle = GM_addStyle(styles);
                    if (insertedStyle && insertedStyle.nodeType === 1) {
                        insertedStyle.id = this.config.styleId;
                    } else if (!document.getElementById(this.config.styleId)) {
                        const marker = document.createElement("meta");
                        marker.id = this.config.styleId;
                        (document.head || document.documentElement).appendChild(marker);
                    }
                    return;
                } catch (_) {
                    /*
                     * Fall through to normal DOM style injection.
                     */
                }
            }

            this.injectStyleElement(styles);
        }

        injectStyleElement(styles) {
            if (document.getElementById(this.config.styleId)) {
                return;
            }

            const styleNode =
                document.createElement("style");

            styleNode.id =
                this.config.styleId;

            styleNode.type =
                "text/css";

            styleNode.textContent =
                styles;

            if (document.head) {
                document.head.appendChild(styleNode);
                return;
            }

            const body = this.getBody();

            if (body) {
                body.appendChild(styleNode);
            }
        }

        /* ========================================================
         * COFFEE BUTTON
         * ======================================================== */

        buildCoffeeButton() {
            coffeeInstanceCount += 1;

            const clipId =
                `tw-arson-nav-coffee-clip-${coffeeInstanceCount}`;

            const bmcLink =
                document.createElement("a");

            bmcLink.className =
                "tw-support-btn tw-bmc";

            bmcLink.href =
                `https://www.buymeacoffee.com/${encodeURIComponent(
                    this.config.bmcId
                )}`;

            bmcLink.target = "_blank";

            bmcLink.rel =
                "noopener noreferrer";

            bmcLink.title =
                "Support ThaWookie";

            bmcLink.setAttribute(
                "aria-label",
                "Buy me a coffee - support ThaWookie"
            );

            /*
             * ----------------------------------------------------
             * Animated coffee cup
             * ----------------------------------------------------
             */

            const cup =
                document.createElement("span");

            cup.className =
                "tw-coffee-cup";

            cup.setAttribute(
                "aria-hidden",
                "true"
            );

            const svg =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "svg"
                );

            svg.setAttribute(
                "width",
                "16"
            );

            svg.setAttribute(
                "height",
                "16"
            );

            svg.setAttribute(
                "viewBox",
                "0 0 24 24"
            );

            svg.setAttribute(
                "fill",
                "none"
            );

            svg.setAttribute(
                "stroke",
                "currentColor"
            );

            svg.setAttribute(
                "stroke-width",
                "1.5"
            );

            svg.setAttribute(
                "aria-hidden",
                "true"
            );

            /*
             * SVG clip path.
             *
             * This is intentionally generated through DOM APIs
             * rather than innerHTML so the only dynamic value,
             * clipId, cannot become an HTML injection vector.
             */

            const defs =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "defs"
                );

            const clipPath =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "clipPath"
                );

            clipPath.setAttribute(
                "id",
                clipId
            );

            const clipShape =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "path"
                );

            clipShape.setAttribute(
                "d",
                "M5 8h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8z"
            );

            clipPath.appendChild(
                clipShape
            );

            defs.appendChild(
                clipPath
            );

            svg.appendChild(
                defs
            );

            /*
             * Coffee liquid.
             *
             * The CSS transform animation controls its visible
             * fill level.
             */
            const coffeeFill =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "rect"
                );

            coffeeFill.setAttribute(
                "class",
                "tw-coffee-fill"
            );

            coffeeFill.setAttribute(
                "x",
                "5"
            );

            coffeeFill.setAttribute(
                "y",
                "8"
            );

            coffeeFill.setAttribute(
                "width",
                "11"
            );

            coffeeFill.setAttribute(
                "height",
                "9"
            );

            coffeeFill.setAttribute(
                "fill",
                "#6f4e37"
            );

            coffeeFill.setAttribute(
                "stroke",
                "none"
            );

            coffeeFill.setAttribute(
                "clip-path",
                `url(#${clipId})`
            );

            svg.appendChild(
                coffeeFill
            );

            /*
             * Cup body outline.
             */
            const cupBody =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "path"
                );

            cupBody.setAttribute(
                "stroke-linecap",
                "round"
            );

            cupBody.setAttribute(
                "stroke-linejoin",
                "round"
            );

            cupBody.setAttribute(
                "d",
                "M5 8h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8z"
            );

            svg.appendChild(
                cupBody
            );

            /*
             * Cup handle.
             */
            const cupHandle =
                document.createElementNS(
                    "http://www.w3.org/2000/svg",
                    "path"
                );

            cupHandle.setAttribute(
                "stroke-linecap",
                "round"
            );

            cupHandle.setAttribute(
                "stroke-linejoin",
                "round"
            );

            cupHandle.setAttribute(
                "d",
                "M16 9h2.5a2.5 2.5 0 0 1 0 5H16"
            );

            svg.appendChild(
                cupHandle
            );

            cup.appendChild(
                svg
            );

            bmcLink.appendChild(
                cup
            );

            /*
             * ----------------------------------------------------
             * Animated label
             * ----------------------------------------------------
             */

            const label =
                document.createElement("span");

            label.className =
                "tw-coffee-label";

            label.setAttribute(
                "aria-hidden",
                "true"
            );

            const supportLabel =
                document.createElement("span");

            supportLabel.textContent =
                "Support the project?";

            const coffeeLabel =
                document.createElement("span");

            coffeeLabel.textContent =
                "Buy me a coffee";

            label.appendChild(
                supportLabel
            );

            label.appendChild(
                coffeeLabel
            );

            bmcLink.appendChild(
                label
            );

            return bmcLink;
        }

        /* ========================================================
         * UI INJECTION
         * ======================================================== */

        injectUI() {
            if (
                this.destroyed ||
                this.isInjecting
            ) {
                return;
            }

            const body =
                this.getBody();

            if (!body) {
                return;
            }

            if (this.isContainerConnected()) {
                return;
            }

            this.isInjecting = true;

            try {
                /*
                 * Remove stale disconnected node, if present.
                 */
                const existingContainer =
                    this.getContainer();

                if (existingContainer) {
                    existingContainer.remove();
                }

                const container =
                    document.createElement("div");

                container.id =
                    this.config.containerId;

                container.setAttribute(
                    "role",
                    "complementary"
                );

                container.setAttribute(
                    "aria-label",
                    "Support ThaWookie"
                );

                /*
                 * Animated Buy Me a Coffee button.
                 */
                const bmcLink =
                    this.buildCoffeeButton();

                /*
                 * ------------------------------------------------
                 * Torn Xanax Tip
                 * ------------------------------------------------
                 */

                const tipLink =
                    document.createElement("a");

                tipLink.href =
                    "https://www.torn.com/item.php";

                tipLink.target =
                    "_blank";

                tipLink.rel =
                    "noopener noreferrer";

                tipLink.className =
                    "tw-support-btn tw-torn-tip";

                tipLink.title =
                    `Opens Items - search "Xanax", ` +
                    `tap Send, enter ThaWookie ` +
                    `[${this.config.tornUserId}]`;

                tipLink.setAttribute(
                    "aria-label",
                    `Send a Xanax tip to ThaWookie ` +
                    `[${this.config.tornUserId}]`
                );

                tipLink.textContent =
                    "💊 Send a Xanax Tip";

                /*
                 * Assemble donation controls.
                 */
                container.appendChild(
                    bmcLink
                );

                container.appendChild(
                    tipLink
                );

                /*
                 * Mount inside the host's Settings section.
                 */
                body.appendChild(
                    container
                );
            } finally {
                this.isInjecting = false;
            }
        }

        /* ========================================================
         * MUTATION OBSERVER
         * ======================================================== */

        attachObserver() {
            if (
                this.destroyed ||
                this.observerAttached ||
                typeof MutationObserver === "undefined"
            ) {
                return;
            }

            const body =
                this.getBody();

            if (!body) {
                return;
            }

            this.observer =
                new MutationObserver(
                    (mutationList) => {
                        if (
                            this.destroyed ||
                            this.isInjecting
                        ) {
                            return;
                        }

                        let relevantMutation =
                            false;

                        for (
                            const mutation
                            of mutationList
                        ) {
                            if (
                                mutation.type !==
                                "childList"
                            ) {
                                continue;
                            }

                            if (
                                mutation.removedNodes
                                    .length > 0
                            ) {
                                relevantMutation =
                                    true;

                                break;
                            }
                        }

                        if (
                            !relevantMutation
                        ) {
                            return;
                        }

                        if (
                            !this.isContainerConnected()
                        ) {
                            this.injectStyles();
                            this.injectUI();
                        }
                    }
                );

            this.observer.observe(
                body,
                {
                    childList: true,
                    subtree: true
                }
            );

            this.observerAttached = true;
        }

        /* ========================================================
         * CLEANUP
         * ======================================================== */

        destroy() {
            this.destroyed = true;

            if (this.observer) {
                try {
                    this.observer.disconnect();
                } catch (_) {
                    /*
                     * Nothing further required.
                     */
                }
            }

            this.observer = null;
            this.observerAttached = false;

            const container =
                this.getContainer();

            if (container) {
                container.remove();
            }
        }
    }


/**
 * File: userscript-debugger-module.js
 * Version: 1.0.4
 * Advanced Modular Userscript Debugger with optional DOM Inspector
 * Author: ShavedW00kie (Torn: ThaWookie [2954173] )
 * Namespace: https://github.com/ShavedW00kie/
 * Target: Embedded inside a Torn.com userscript IIFE (desktop and TornPDA).
 * License: BSD-3-Clause
 *
 * Copyright (c) 2026 ShavedW00kie
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 * 1. Redistributions of source code must retain the above copyright notice,
 *    this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
 * LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
 * CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
 * SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 * INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
 * CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
 * ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
 * POSSIBILITY OF SUCH DAMAGE.
 *
 * Integration inside the host userscript's IIFE, AFTER this function definition:
 *   const MyDebug = initializeModularDebugger(GM_info.script.name);
 *   MyDebug.log("Ready");
 *   bugButton.addEventListener("click", () => MyDebug.toggleView());
 *   copyButton.addEventListener("click", function () { void MyDebug.copy(this); });
 *   // Optional: MyDebug.inspect(), MyDebug.inspectElement(element),
 *   // MyDebug.watchElement(element), MyDebug.stopInspection(), MyDebug.destroy().
 *
 * This file is a source module, not an independently installable userscript.
 * The host userscript supplies its own ==UserScript== metadata and IIFE.
 */
function initializeModularDebugger(scriptNamespace) {
    "use strict";
    if (scriptNamespace === undefined) scriptNamespace = "App";

    const randomId = (() => {
        try {
            if (typeof crypto !== "undefined" && crypto.randomUUID) {
                return crypto.randomUUID().replace(/-/g, "");
            }
        } catch (_) { /* WebView fallback. */ }
        return Math.random().toString(36).slice(2) + Date.now().toString(36);
    })();
    const id = `tw-debug-${randomId}`;
    const LIMITS = Object.freeze({
        buffer: (10 * 1024 * 1024) - (900 * 1024),
        entry: 64 * 1024,
        renderEntries: 180,
        renderChars: 128 * 1024,
        report: 15000,
        html: 6000,
        parents: 6,
        children: 12,
        nodes: 65,
        mutations: 40
    });
    const state = {
        logs: [], head: 0, length: 0, destroyed: false, 
        frames: new Set(), statuses: new Map(), resizeObserver: null,
        root: null, logArea: null, inspector: null, inspectorText: null,
        style: null, statusBar: null, highlight: null,
        panelMode: "logs", selected: null, picking: false,
        watching: false, changeLog: [],
        observer: null, parentObserver: null, uiObserver: null,
        observedBody: null, renderPending: false,
        pendingMutations: 0, mutationLogPending: false,
        viewportListeners: false, highlightPending: false
    };
    const SENSITIVE = /(?:^key$|api[_-]?key|apikey|token|auth|authorization|cookie|secret|passwd|password|csrf|session|bearer|credential|client[_-]?secret|refresh[_-]?token|access[_-]?token)/i;
    const SAFE_ATTRIBUTES = new Set([
        "id", "class", "role", "type", "aria-expanded",
        "aria-hidden", "data-testid", "data-test", "data-role", "data-state"
    ]);

    /* ---------- Redacted, bounded logging ---------- */
    function redact(value) {
        return String(value)
            .replace(/\b(?:Authorization|Proxy-Authorization)\s*:\s*[^\r\n]+/gi, "Authorization: [REDACTED]")
            .replace(/\b[A-Za-z0-9]{16}\b/g, "[POSSIBLE KEY REDACTED]")
            // Bearer tokens and known secret-bearing URL parameters.
            .replace(/(\bBearer\s+)[A-Za-z0-9._~+/-]+/gi, "$1[REDACTED]")
            .replace(/([?&](?:key|api_key|token|access_token|refresh_token|secret|session|csrf)=)[^&#\s\"'<>}\]]+/gi, "$1[REDACTED]")
            // Quoted property values, including embedded spaces.
            .replace(/(["']?(?:api[_-]?key|apikey|token|authorization|cookie|password|passwd|secret|csrf|session|access[_-]?token|refresh[_-]?token)["']?\s*[:=]\s*)(["'])([^"']*)\2/gi,
                (_, prefix, quote) => `${prefix}${quote}[REDACTED]${quote}`)
            // Unquoted key=value patterns.
            .replace(/(["']?(?:api[_-]?key|apikey|token|authorization|cookie|password|passwd|secret|csrf|session|access[_-]?token|refresh[_-]?token)["']?\s*[:=]\s*)(?!["'])([^\s"',;}&\]]+)/gi,
                (_, prefix) => `${prefix}[REDACTED]`);
    }

    // Does not call getters or toJSON. Proxies can still execute traps; never
    // deliberately pass hostile proxies to an in-process diagnostic function.
    function safeSerialize(value) {
        let remaining = 240;
        const path = new WeakSet();
        function visit(item, depth) {
            if (--remaining < 0) return "[Traversal limit]";
            if (typeof item === "string") return redact(item.slice(0, 8192));
            if (item === null || typeof item === "boolean" || typeof item === "number") return item;
            if (typeof item === "undefined") return "[undefined]";
            if (typeof item === "bigint" || typeof item === "symbol") return String(item);
            if (typeof item === "function") return "[Function]";
            if (path.has(item)) return "[Circular]";
            if (depth >= 5) return "[Depth limit]";
            path.add(item);
            try {
                const result = Object.create(null);
                let count = 0;
                if (item instanceof Error) {
                    for (const key of ["name", "message", "stack"]) {
                        const descriptor = Object.getOwnPropertyDescriptor(item, key);
                        result[key] = descriptor && "value" in descriptor
                            ? visit(descriptor.value, depth + 1) : "[Unavailable/accessor]";
                    }
                }
                // for-in permits early exit without allocating Object.keys for
                // every property. Reflection itself is not a hard time limit.
                for (const key in item) {
                    if (!Object.prototype.hasOwnProperty.call(item, key)) continue;
                    if (++count > 40 || remaining <= 0) { result["[Truncated]"] = true; break; }
                    const descriptor = Object.getOwnPropertyDescriptor(item, key);
                    result[redact(key.slice(0, 160))] = SENSITIVE.test(key) ? "[REDACTED]"
                        : descriptor && "value" in descriptor ? visit(descriptor.value, depth + 1) : "[Accessor omitted]";
                }
                return result;
            } catch (_) { return "[Unserializable]"; }
            finally { path.delete(item); }
        }
        try {
            if (typeof value === "string") return redact(value.slice(0, LIMITS.entry));
            return JSON.stringify(visit(value, 0));
        } catch (_) { return "[Unserializable]"; }
    }
    function scheduleFrame(callback) {
        if (state.destroyed) return;
        if (typeof requestAnimationFrame !== "function") { callback(); return; }
        const handle = requestAnimationFrame(() => {
            state.frames.delete(handle);
            if (!state.destroyed) callback();
        });
        state.frames.add(handle);
    }
    function trim(text, max) {
        text = String(text);
        return text.length > max ? `${text.slice(0, Math.max(0, max - 17))}[TRUNCATED]` : text;
    }
    function log(message, level = "INFO") {
        if (state.destroyed) return;
        const label = typeof level === "string" && /^(INFO|WARN|ERROR|DEBUG)$/i.test(level) ? level.toUpperCase() : "INFO";
        const timestamp = new Date().toISOString();
        const entry = trim(`[${timestamp}] [${label}] ${safeSerialize(message)}`, LIMITS.entry);
        const size = entry.length + 1;
        while (state.head < state.logs.length && state.length + size > LIMITS.buffer) {
            state.length -= state.logs[state.head].length + 1;
            state.logs[state.head++] = null; // Release pruned strings immediately.
        }
        if (state.head > 2048) { state.logs = state.logs.slice(state.head); state.head = 0; }
        state.logs.push(entry);
        state.length += size;
        queueRender();
    }
    const info = message => log(message, "INFO");
    const warn = message => log(message, "WARN");
    const error = message => log(message, "ERROR");
    function clear() {
        state.logs.length = 0;
        state.head = 0;
        state.length = 0;
        renderLogs();
    }
    function queueRender() {
        if (!state.logArea || !state.root || state.root.hidden || state.panelMode !== "logs") return;
        if (state.renderPending) return;
        state.renderPending = true;
        scheduleFrame(() => { state.renderPending = false; renderLogs(); });
    }
    function renderLogs() {
        if (state.destroyed || !state.root || state.root.hidden || !state.logArea || !state.logArea.isConnected || state.panelMode !== "logs") return;
        const subset = [];
        let chars = 0;
        for (let i = state.logs.length - 1; i >= state.head && subset.length < LIMITS.renderEntries; i--) {
            if (chars + state.logs[i].length + 1 > LIMITS.renderChars) break;
            subset.unshift(state.logs[i]); chars += state.logs[i].length + 1;
        }
        const skipped = state.logs.length - state.head - subset.length;
        state.logArea.textContent = (skipped ? `[${skipped} earlier entries retained for copying]\n` : "") + subset.join("\n");
        state.logArea.scrollTop = state.logArea.scrollHeight;
    }

    /* ---------- Clipboard (Tampermonkey, TornPDA, browser) ---------- */
    function copyFallback(text) {
        if (!document.body) return false;
        const input = document.createElement("textarea");
        const previousFocus = document.activeElement;
        const selection = typeof window.getSelection === "function" ? window.getSelection() : null;
        const ranges = [];
        if (selection) for (let i = 0; i < selection.rangeCount; i++) ranges.push(selection.getRangeAt(i).cloneRange());
        let caret = null;
        try { if (previousFocus && typeof previousFocus.selectionStart === "number") caret = [previousFocus.selectionStart, previousFocus.selectionEnd, previousFocus.selectionDirection]; } catch (_) {}
        input.value = text;
        input.readOnly = true;
        input.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;z-index:-1";
        try {
            document.body.appendChild(input);
            input.focus();
            input.select();
            input.setSelectionRange(0, text.length);
            return Boolean(document.execCommand("copy"));
        } catch (_) { return false; }
        finally {
            input.remove();
            try { if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
                if (caret) previousFocus.setSelectionRange(...caret);
                if (selection) { selection.removeAllRanges(); ranges.forEach(range => selection.addRange(range)); } } catch (_) { /* Non-focusable element. */ }
        }
    }
    async function writeClipboard(text) {
        try {
            if (typeof GM_setClipboard === "function") {
                await Promise.resolve(GM_setClipboard(text, "text"));
                return true;
            }
            if (typeof GM !== "undefined" && typeof GM.setClipboard === "function") {
                await GM.setClipboard(text, "text");
                return true;
            }
        } catch (_) { /* Try browser APIs. */ }
        if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
            try { await navigator.clipboard.writeText(text); return true; }
            catch (_) { /* Restricted WebView. */ }
        }
        return copyFallback(text);
    }
    function showCopyResult(button, result) {
        if (state.destroyed || !button || !button.isConnected) return;
        let saved = state.statuses.get(button);
        if (saved) clearTimeout(saved.timer);
        else saved = { nodes: Array.from(button.childNodes), timer: null };
        button.textContent = result;
        // This timer is only UI feedback, never element discovery or polling.
        saved.timer = setTimeout(() => {
            button.replaceChildren(...saved.nodes);
            state.statuses.delete(button);
        }, 1300);
        state.statuses.set(button, saved);
    }
    async function copy(button = null) {
        if (state.destroyed) return false;
        const text = state.logs.slice(state.head).join("\n");
        if (!text) { showCopyResult(button, "Empty"); return false; }
        const success = await writeClipboard(text);
        showCopyResult(button, success ? "Copied!" : "Failed");
        if (!success) warn("Clipboard unavailable. Open debugger to select and copy manually.");
        return success;
    }

    /* ---------- Safe DOM descriptions ---------- */
    function isElement(node) { return Boolean(node && node.nodeType === 1 && node.tagName); }
    function tag(node) { return isElement(node) ? node.tagName.toLowerCase() : "(none)"; }
    function describe(node) {
        if (!isElement(node)) return "(none)";
        let text = tag(node);
        const nodeId = node.getAttribute("id");
        if (nodeId && !SENSITIVE.test(nodeId)) text += `#${trim(redact(nodeId), 50)}`;
        const classes = Array.from(node.classList || []).filter(name => !SENSITIVE.test(name)).slice(0, 3);
        if (classes.length) text += "." + classes.map(name => trim(redact(name), 48)).join(".");
        return trim(text, 180);
    }
    function selectorSegment(node) {
        if (!isElement(node)) return "";
        const nodeId = node.getAttribute("id");
        if (nodeId && /^[A-Za-z_][\w-]{0,60}$/.test(nodeId) && !SENSITIVE.test(nodeId)) {
            return `#${nodeId}`;
        }
        let part = tag(node);
        const classNames = Array.from(node.classList || [])
            .filter(name => /^[A-Za-z_][\w-]{0,45}$/.test(name) && !SENSITIVE.test(name))
            .slice(0, 2);
        part += classNames.map(name => `.${name}`).join("");
        if (node.parentElement) {
            const same = Array.from(node.parentElement.children).filter(sibling => sibling.tagName === node.tagName);
            if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
        }
        return part;
    }
    function makeSelector(element) {
        const segments = [];
        let current = element;
        for (let step = 0; step < LIMITS.parents && isElement(current); step++) {
            const segment = selectorSegment(current);
            segments.unshift(segment);
            if (segment.startsWith("#")) break;
            current = current.parentElement;
        }
        const selector = segments.join(" > ");
        if (selector.length > 500) return "(selector exceeds safe length)";
        if (redact(selector) !== selector) return "(selector omitted: possible credential)";
        return selector;
    }
    function safeAttributeText(element) {
        const result = [];
        if (!isElement(element)) return "";
        for (const attr of Array.from(element.attributes || [])) {
            if (!SAFE_ATTRIBUTES.has(attr.name) || SENSITIVE.test(attr.name)) continue;
            if (SENSITIVE.test(attr.value)) continue;
            result.push(`${attr.name}="${escapeHTML(trim(redact(attr.value), 90))}"`);
            if (result.length >= 8) break;
        }
        return result.length ? ` ${result.join(" ")}` : "";
    }
    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]);
    }
    function structuralHTML(element) {
        let budget = LIMITS.nodes;
        const skip = /^(script|style|noscript|template|iframe|object|embed)$/i;
        function recurse(node, depth) {
            if (!isElement(node) || budget-- <= 0) return "";
            const name = tag(node);
            const open = `<${name}${safeAttributeText(node)}>`;
            if (skip.test(name)) return `${open}[contents omitted]</${name}>`;
            if (depth >= 2) return `${open}[descendants omitted]</${name}>`;
            const kids = Array.from(node.children).slice(0, LIMITS.children);
            const nested = kids.map(child => recurse(child, depth + 1)).join("\n");
            const note = node.children.length > LIMITS.children ? "\n[additional children omitted]" : "";
            return `${open}${nested ? `\n${nested}${note}\n` : "[text omitted]"}</${name}>`;
        }
        return trim(recurse(element, 0), LIMITS.html);
    }
    function reactRootHint(element) {
        let node = element;
        for (let i = 0; i < LIMITS.parents && isElement(node); i++, node = node.parentElement) {
            const candidateId = node.getAttribute("id") || "";
            if (/^(?:react-root|root|__next)$/i.test(candidateId) || node.hasAttribute("data-reactroot")) {
                return `${describe(node)} (heuristic only)`;
            }
        }
        return "Not detected (does not rule out React)";
    }
    function getInspectionReport() {
        const element = state.selected;
        if (!isElement(element)) return "No element selected.";
        const ancestors = [];
        let ancestor = element.parentElement;
        for (let i = 0; i < LIMITS.parents && isElement(ancestor); i++, ancestor = ancestor.parentElement) {
            ancestors.push(`  ${i + 1}. ${describe(ancestor)}`);
        }
        const children = Array.from(element.children).slice(0, LIMITS.children)
            .map((child, index) => `  ${index + 1}. ${describe(child)}`);
        const page = typeof location !== "undefined"
            ? (location.origin === "null" ? "(local document)" : `${location.origin}${location.pathname}`)
            : "(unknown)";
        return trim(redact([
            `DOM INSPECTION | ${redact(String(scriptNamespace))}`,
            `Time: ${new Date().toISOString()}`,
            `Page (query omitted): ${redact(page)}`,
            `Selected: ${describe(element)}`,
            `Connected: ${element.isConnected}`,
            `Selector (best effort): ${makeSelector(element)}`,
            `React container hint: ${reactRootHint(element)}`,
            `Parent chain:\n${ancestors.join("\n") || "  (none)"}`,
            `Immediate children (${element.children.length}):\n${children.join("\n") || "  (none)"}`,
            `Sibling context: previous=${describe(element.previousElementSibling)}, next=${describe(element.nextElementSibling)}`,
            `Structural preview (text nodes, form values, URLs and scripts omitted; review attributes before sharing):\n${structuralHTML(element)}`,
            `Recent observed mutations (${state.changeLog.length}):\n${state.changeLog.join("\n") || "  (none)"}`
        ].join("\n\n")), LIMITS.report);
    }

    /* ---------- On-demand DOM selection and mutation watch ---------- */
    function isOurUI(node) {
        return Boolean(isElement(node) && (
            (state.root && state.root.contains(node)) ||
            (state.highlight && state.highlight.contains(node))
        ));
    }
    function ensureHighlight() {
        if (state.destroyed || !state.selected || !state.root || state.root.hidden || state.panelMode !== "inspect") return null;
        if (state.highlight && state.highlight.isConnected) return state.highlight;
        if (!document.body) return null;
        const node = document.createElement("div");
        node.setAttribute("aria-hidden", "true");
        node.style.cssText = "position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #00dbff;box-shadow:0 0 0 1px #001e28;box-sizing:border-box;display:none";
        document.body.appendChild(node);
        state.highlight = node;
        return node;
    }
    function updateHighlight() {
        const marker = ensureHighlight();
        if (!marker) return;
        const node = state.selected;
        if (!isElement(node) || !node.isConnected || !state.root || state.root.hidden || state.panelMode !== "inspect") {
            marker.style.display = "none";
            return;
        }
        const rect = node.getBoundingClientRect();
        marker.style.display = "block";
        marker.style.top = `${rect.top}px`;
        marker.style.left = `${rect.left}px`;
        marker.style.width = `${rect.width}px`;
        marker.style.height = `${rect.height}px`;
    }
    function onViewportChanged() {
        if (state.destroyed || !state.selected || state.highlightPending || state.panelMode !== "inspect") return;
        state.highlightPending = true;
        scheduleFrame(() => {
            state.highlightPending = false;
            updateHighlight();
        });
    }
    function setViewportListeners(enable) {
        if (typeof window === "undefined" || enable === state.viewportListeners) return;
        state.viewportListeners = enable;
        const method = enable ? "addEventListener" : "removeEventListener";
        window[method]("scroll", onViewportChanged, true);
        window[method]("resize", onViewportChanged);
    }
    function removeHighlight() {
        if (state.highlight) { state.highlight.remove(); state.highlight = null; }
    }
    function updateInspector() {
        if (!state.inspectorText) return;
        state.inspectorText.textContent = state.selected ? trim([
            `Selected: ${describe(state.selected)}`,
            `Parent: ${describe(state.selected.parentElement)}`,
            `Children: ${state.selected.children.length}`,
            `Selector: ${makeSelector(state.selected)}`,
            `Connected: ${state.selected.isConnected}`,
            `Watch: ${state.watching ? "ON" : "OFF"} | Changes: ${state.changeLog.length}`
        ].join("\n"), 1100) : "Tap Pick, then tap a Torn page element.\nNo page data is collected until inspection is used.";
        if (state.statusBar) state.statusBar.textContent = state.picking ? "PICK MODE: tap a page element or press Esc" : "Inspector idle";
        updateHighlight();
    }
    function suppressPickAction(event) {
        if (isOurUI(event.target)) return;
        event.stopImmediatePropagation();
        // Preserve the browser synthetic click needed for tap selection.
    }
    function onPickClick(event) {
        if (isOurUI(event.target)) return;
        // Capture before Torn/React click handlers so selecting a link does not navigate.
        event.preventDefault();
        event.stopImmediatePropagation();
        if (isElement(event.target)) inspectElement(event.target);
        stopPicker();
    }
    function onPickKey(event) {
        if (event.key === "Escape") {
            event.preventDefault();
            stopPicker();
            updateInspector();
        }
    }
    function startPicker() {
        if (state.destroyed || !state.root || !state.root.isConnected || state.root.hidden || state.picking) return;
        state.picking = true;
        document.addEventListener("click", onPickClick, true);
        ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"].forEach(type => document.addEventListener(type, suppressPickAction, { capture: true, passive: false }));
        document.addEventListener("keydown", onPickKey, true);
        updateInspector();
    }
    function stopPicker() {
        if (!state.picking) return;
        state.picking = false;
        document.removeEventListener("click", onPickClick, true);
        ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"].forEach(type => document.removeEventListener(type, suppressPickAction, true));
        document.removeEventListener("keydown", onPickKey, true);
        updateInspector();
    }
    function stopWatch() {
        if (state.observer) state.observer.disconnect();
        if (state.parentObserver) state.parentObserver.disconnect();
        state.observer = null;
        state.parentObserver = null;
        state.watching = false;
        state.pendingMutations = 0;
        updateInspector();
    }
    function handleMutations(mutations) {
        if (!state.watching) return;
        const stamp = new Date().toISOString();
        let changed = 0;
        for (const mutation of mutations) {
            if (changed >= 8) break;
            const detail = mutation.type === "characterData" ? "text node changed (content omitted)" : mutation.type === "attributes"
                ? `attribute ${mutation.attributeName} on ${describe(mutation.target)}`
                : `childList (+${mutation.addedNodes.length}/-${mutation.removedNodes.length}) on ${describe(mutation.target)}`;
            state.changeLog.push(`[${stamp}] ${detail}`);
            changed++;
        }
        while (state.changeLog.length > LIMITS.mutations) state.changeLog.shift();
        if (changed) {
            state.pendingMutations += changed;
            if (!state.mutationLogPending) {
                state.mutationLogPending = true;
                scheduleFrame(() => {
                    state.mutationLogPending = false;
                    const count = state.pendingMutations;
                    state.pendingMutations = 0;
                    if (count && state.watching) log(`DOM watch: ${count} sampled change(s) near ${describe(state.selected)}`, "DEBUG");
                });
            }
        }
        if (state.selected && !state.selected.isConnected) {
            warn(`DOM watch: selected element detached: ${describe(state.selected)}`);
            stopWatch();
        }
        updateInspector();
    }
    function watchElement(element = state.selected) {
        if (state.destroyed || !isElement(element) || !element.isConnected || element === document.documentElement || element === document.body) {
            warn("DOM watch requires a specific element, not the document root/body.");
            return false;
        }
        if (typeof MutationObserver === "undefined") {
            warn("MutationObserver is unavailable in this WebView.");
            return false;
        }
        stopWatch();
        if (element !== state.selected && !inspectElement(element)) return false;
        state.changeLog.length = 0;
        // Observe the chosen subtree and direct child lists along its ancestor chain.
        state.observer = new MutationObserver(handleMutations);
        state.observer.observe(element, {
            attributes: true, childList: true, characterData: true, subtree: true,
            attributeFilter: ["class", "id", "role", "aria-expanded", "hidden", "disabled", "data-state"]
        });
        if (element.parentElement) {
            state.parentObserver = new MutationObserver(handleMutations);
            let ancestor = element.parentElement;
            while (ancestor) {
                state.parentObserver.observe(ancestor, { childList: true });
                ancestor = ancestor.parentNode;
            }
        }
        state.watching = true;
        info(`DOM watch enabled: ${describe(element)}`);
        updateInspector();
        return true;
    }
    function moveSelection(direction) {
        const selected = state.selected;
        if (!isElement(selected)) return;
        const next = direction === "parent" ? selected.parentElement : selected.firstElementChild;
        if (next && next !== document.body && next !== document.documentElement) inspectElement(next);
    }
    function inspectElement(element) {
        if (state.destroyed || !isElement(element) || isOurUI(element) || !ensureUI()) return false;
        if (state.watching && state.selected !== element) stopWatch();
        state.selected = element;
        if (state.resizeObserver) state.resizeObserver.disconnect();
        if (typeof ResizeObserver === "function") {
            state.resizeObserver = new ResizeObserver(onViewportChanged);
            state.resizeObserver.observe(element);
        }
        state.changeLog.length = 0;
        showPanel("inspect");
        updateInspector();
        info(`DOM selected: ${describe(element)} | ${makeSelector(element)}`);
        return true;
    }
    function inspect() {
        if (!showPanel("inspect")) return false;
        startPicker();
        return true;
    }
    function stopInspection() {
        stopPicker();
        stopWatch();
        state.selected = null;
        if (state.resizeObserver) state.resizeObserver.disconnect();
        state.resizeObserver = null;
        state.changeLog.length = 0;
        removeHighlight();
        setViewportListeners(false);
        if (state.root && !state.root.hidden) showPanel("logs");
    }
    async function copyInspection(button = null) {
        if (state.destroyed) return false;
        if (!state.selected) { showCopyResult(button, "No selection"); return false; }
        const result = await writeClipboard(getInspectionReport());
        showCopyResult(button, result ? "Copied!" : "Failed");
        return result;
    }

    /* ---------- Compact UI, created on first use ---------- */
    function createButton(text, label, handler) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.title = label;
        button.setAttribute("aria-label", label);
        button.className = `${id}-btn`;
        button.addEventListener("click", handler);
        return button;
    }
    function ensureStyles() {
        if (state.destroyed) return;
        if (state.style && state.style.isConnected) return;
        if (!document.head && !document.body) return;
        const style = document.createElement("style");
        style.id = `${id}-styles`;
        style.textContent = `
          @keyframes ${id}-reset {from{opacity:.7}to{opacity:1}}
          .${id}-flash{animation:${id}-reset 1.3s ease 1}
          #${id}{position:fixed;right:12px;bottom:12px;width:min(430px,calc(100vw - 24px));
            height:320px;max-height:70vh;display:flex;flex-direction:column;gap:8px;padding:10px;
            background:#191919;color:#e2ffe7;border:1px solid #46db85;border-radius:8px;
            box-shadow:0 6px 25px #0009;box-sizing:border-box;font:12px/1.45 monospace;
            z-index:2147483647;touch-action:manipulation}
          #${id}[hidden],#${id} [hidden]{display:none!important}
          #${id} button{font:11px/1.2 sans-serif;min-height:30px;cursor:pointer}
          #${id} .${id}-btn{border:1px solid #616161;border-radius:4px;background:#292929;
            color:#fff;padding:6px;touch-action:manipulation}
          #${id} .${id}-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
          #${id} .${id}-title{font-weight:bold;flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis}
          #${id} .${id}-body{flex:1;min-height:0;overflow:auto;white-space:pre-wrap;
            overflow-wrap:anywhere;user-select:text}
          #${id} .${id}-actions{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:5px}
          #${id} .${id}-status{font-size:11px;color:#ace3fc}
          #${id} button:focus-visible{outline:2px solid #91dfff;outline-offset:2px}
          @media(max-width:480px){#${id}{right:8px;bottom:8px;width:calc(100vw - 16px);
            height:290px;font-size:11px}}
          @media(prefers-reduced-motion:reduce){.${id}-flash{animation:none}}
        `;
        (document.head || document.body).appendChild(style);
        state.style = style;
    }
    function ensureUI() {
        if (state.destroyed) return false;
        if (state.root && state.root.isConnected) { ensureStyles(); return true; }
        if (!document.body) return false;
        ensureStyles();
        const root = document.createElement("section");
        root.id = id;
        root.hidden = true;
        root.setAttribute("aria-label", `Debug console: ${String(scriptNamespace)}`);
        const toolbar = document.createElement("div");
        toolbar.className = `${id}-toolbar`;
        const title = document.createElement("span");
        title.className = `${id}-title`;
        title.textContent = `🪲 ${String(scriptNamespace)}`;
        toolbar.append(title,
            createButton("Copy", "Copy logs", function () { void copy(this); }),
            createButton("Clear", "Clear logs", clear),
            createButton("🔍", "Inspect Torn DOM element", inspect),
            createButton("Hide", "Hide debugger", () => toggleView()));
        const logArea = document.createElement("pre");
        logArea.className = `${id}-body`;
        logArea.style.margin = "0";
        const inspector = document.createElement("div");
        inspector.className = `${id}-body`;
        inspector.hidden = true;
        const actions = document.createElement("div");
        actions.className = `${id}-actions`;
        actions.append(
            createButton("Pick", "Pick element by tapping it", startPicker),
            createButton("↑ Parent", "Inspect parent element", () => moveSelection("parent")),
            createButton("↓ Child", "Inspect first child element", () => moveSelection("child")),
            createButton("Watch", "Watch selected element for DOM mutations", () => { watchElement(); }),
            createButton("Stop watch", "Disconnect mutation observers", stopWatch),
            createButton("Copy DOM", "Copy sanitized DOM report", function () { void copyInspection(this); }),
            createButton("Exit", "Close inspector", stopInspection));
        const status = document.createElement("div");
        status.className = `${id}-status`;
        const details = document.createElement("pre");
        details.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0;font:inherit";
        inspector.append(actions, status, details);
        root.append(toolbar, logArea, inspector);
        document.body.appendChild(root);
        Object.assign(state, { root, logArea, inspector, inspectorText: details, statusBar: status });
        attachUIObserver();
        return true;
    }
    function attachUIObserver() {
        if (typeof MutationObserver === "undefined" || !document.body) return;
        if (state.uiObserver) state.uiObserver.disconnect();
        // Only direct children of body, not the constantly changing React subtree.
        state.uiObserver = new MutationObserver(() => {
            if (state.root && (!state.root.isConnected || state.observedBody !== document.body)) {
                stopPicker();
                stopWatch();
                removeHighlight();
                setViewportListeners(false);
                if (state.root) state.root.remove();
                if (state.resizeObserver) state.resizeObserver.disconnect();
                state.resizeObserver = null;
                state.selected = null;
                state.root = state.logArea = state.inspector = state.inspectorText = state.statusBar = null;
                state.uiObserver.disconnect();
            }
        });
        state.uiObserver.observe(document.body, { childList: true });
        if (document.documentElement) state.uiObserver.observe(document.documentElement, { childList: true });
        state.observedBody = document.body;
    }
    function showPanel(panel) {
        if (!ensureUI()) return false;
        state.root.hidden = false;
        state.panelMode = panel;
        setViewportListeners(panel === "inspect");
        state.logArea.hidden = panel !== "logs";
        state.inspector.hidden = panel !== "inspect";
        if (panel === "logs") renderLogs();
        else updateInspector();
        return true;
    }
    function toggleView() {
        if (!ensureUI()) return false;
        if (!state.root.hidden) {
            // A hidden debugger must not keep an active DOM picker or watch.
            stopInspection();
            state.root.hidden = true;
            return false;
        }
        showPanel("logs");
        return true;
    }

    function destroy() {
        if (state.destroyed) return;
        state.destroyed = true;
        stopInspection();
        if (state.uiObserver) state.uiObserver.disconnect();
        if (state.resizeObserver) state.resizeObserver.disconnect();
        for (const handle of state.frames) {
            if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
        }
        state.frames.clear();
        for (const [button, saved] of state.statuses) {
            clearTimeout(saved.timer);
            button.replaceChildren(...saved.nodes);
        }
        state.statuses.clear();
        if (state.root) state.root.remove();
        if (state.style) state.style.remove();
        removeHighlight();
        state.root = state.logArea = state.inspector = state.inspectorText = state.statusBar = state.style = null;
        clear();
    }

    return Object.freeze({
        log, info, warn, error, copy, clear, toggleView,
        inspect, inspectElement, watchElement, stopInspection,
        getInspectionReport, copyInspection, destroy
    });
}

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
})(typeof GM_info !== "undefined" && GM_info?.script?.name ? GM_info :
    typeof GM !== "undefined" && GM.info?.script?.name ? GM.info :
    { script: { name: "Torn-Arson-Navigator", version: "1.0.5" } });
