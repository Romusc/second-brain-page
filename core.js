// Moteur : lecture et modification du Markdown. Fonctions pures, sans accès réseau ni page.
// Une modification est un objet simple (rejouable après un conflit ou hors ligne), appliqué par applyOp.

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const utc = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const str = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return str(d); };
export const diffDays = (a, b) => Math.round((utc(a) - utc(b)) / 864e5);
export const monday = (s) => addDays(s, -((utc(s).getUTCDay() + 6) % 7));
const addMonths = (s, n) => {
  const d = utc(s), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return str(d);
};

const TASK = /^(\s*)- \[([ xX])\] (.*)$/;
const DATE = "(\\d{4}-\\d{2}-\\d{2})";
const pick = (s, e) => (s.match(new RegExp(`${e}\\uFE0F?\\s*${DATE}`, "u")) || [])[1] || "";
const META = /(?:📅|⏳|🛫|➕|✅|❌)\uFE0F?\s*\d{4}-\d{2}-\d{2}|🔁\uFE0F?\s*[^📅⏳🛫➕✅❌⏫🔼🔽#]+|[⏫🔼🔽]\uFE0F?|(?<=^|\s)#[\p{L}\d_/-]+/gu;
const indent = (l) => l.match(/^\s*/)[0].replace(/\t/g, "    ").length;

/** Toutes les tâches d'un fichier, avec leur section et leurs détails. */
export function parseTasks(text, path = "") {
  const lines = text.split("\n"), out = [];
  let h2 = "", h3 = "", fence = false;
  lines.forEach((raw, n) => {
    if (/^\s*```/.test(raw)) fence = !fence;
    if (fence) return;
    let m;
    if ((m = raw.match(/^## (.*)/))) { h2 = m[1].trim(); h3 = ""; return; }
    if ((m = raw.match(/^### (.*)/))) { h3 = m[1].trim(); return; }
    if (!(m = raw.match(TASK))) return;
    const body = m[3], t = {
      path, n, raw, level: indent(raw), done: m[2] !== " ", h2, h3,
      text: body.replace(META, " ").replace(/\s+/g, " ").trim(),
      due: pick(body, "📅"), planned: pick(body, "⏳"), doneOn: pick(body, "✅"),
      rec: ((body.match(/🔁\uFE0F?\s*([^📅⏳🛫➕✅❌⏫🔼🔽#]+)/u) || [])[1] || "").trim(),
      high: /⏫/u.test(body), tags: body.match(/(?<=^|\s)#[\p{L}\d_/-]+/gu) || [], notes: [], parent: null,
    };
    for (let i = n + 1; i < lines.length && lines[i].trim() && indent(lines[i]) > t.level && !TASK.test(lines[i]); i++)
      t.notes.push(lines[i].trim().replace(/^[-*] /, ""));
    for (let i = out.length - 1; i >= 0; i--) if (out[i].h2 === h2 && out[i].level < t.level) { if (t.level) t.parent = out[i]; break; }
    if (t.text && !/^(…|\.\.\.)$/.test(t.text)) out.push(t);
  });
  return out;
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** Prochaine date d'une récurrence « every … », ou "" si la règle n'est pas reconnue. */
export function nextDate(rule, from, today) {
  const done = /\bwhen done\b/i.test(rule), base = done || !from ? today : from;
  const r = rule.toLowerCase().replace("when done", "").trim();
  const wd = DAYS.indexOf((r.match(/^every (\w+)$/) || [])[1]);
  if (wd >= 0) return addDays(base, ((wd - utc(base).getUTCDay() + 6) % 7) + 1);
  const m = r.match(/^every (?:(\d+) )?(day|week|month|year)s?$/);
  if (!m) return "";
  const k = +(m[1] || 1);
  if (!k) return "";
  return m[2] === "day" ? addDays(base, k) : m[2] === "week" ? addDays(base, 7 * k) : addMonths(base, m[2] === "year" ? 12 * k : k);
}

/** Récrit une ligne de tâche avec un nouveau texte et une nouvelle échéance, en gardant ses autres marqueurs. */
export function editLine(raw, { text, due }) {
  const m = raw.match(TASK);
  if (!m) return raw;
  const meta = (m[3].match(META) || []).map((x) => x.trim()).filter((x) => !x.startsWith("📅"));
  if (due) meta.unshift(`📅 ${due}`);
  return `${m[1]}- [${m[2]}] ${[clean(text), ...meta].join(" ")}`;
}
export const clean = (s) => String(s).replace(/\s+/g, " ").trim();

const locate = (lines, op) => {
  let best = -1;
  lines.forEach((l, i) => { if (l === op.raw && (best < 0 || Math.abs(i - op.n) < Math.abs(best - op.n))) best = i; });
  return best;
};
const blockEnd = (lines, i) => { let j = i + 1; while (j < lines.length && lines[j].trim() && indent(lines[j]) > indent(lines[i])) j++; return j; };
/** Bornes d'une section ; `heading` contient ses dièses. */
const section = (lines, heading) => {
  const s = lines.findIndex((l) => l.trim() === heading);
  if (s < 0) return null;
  const lvl = heading.match(/^#+/)[0].length;
  let e = s + 1;
  while (e < lines.length && !(/^#+ /.test(lines[e]) && lines[e].match(/^#+/)[0].length <= lvl)) e++;
  return [s, e];
};
const addTo = (lines, heading, add) => {
  let r = section(lines, heading);
  if (!r) {
    while (lines.length && !lines.at(-1).trim()) lines.pop();
    if (lines.length) lines.push("");
    lines.push(heading, "");
    r = [lines.length - 2, lines.length];
  }
  let [s, e] = r;
  const sub = lines.slice(s + 1, e).findIndex((l) => /^#+ /.test(l));
  if (sub >= 0) e = s + 1 + sub;
  let i = e;
  while (i > s + 1 && !lines[i - 1].trim()) i--;
  const blank = i === s + 1;
  lines.splice(i, e - i, ...(blank ? [""] : []), ...add, "");
};

/** Applique une modification. Renvoie null si l'élément visé n'existe plus. */
export function applyOp(text, op) {
  const lines = text.split("\n");
  const end = () => lines.join("\n").replace(/\n+$/, "\n");
  switch (op.op) {
    case "toggle": {
      const i = locate(lines, op);
      if (i < 0) return null;
      const m = lines[i].match(TASK);
      if (m[2] !== " ") { lines[i] = `${m[1]}- [ ] ${m[3].replace(/\s*✅\uFE0F?\s*\d{4}-\d{2}-\d{2}/gu, "")}`; return end(); }
      const [t] = parseTasks(lines[i]);
      lines[i] = `${m[1]}- [x] ${m[3].trimEnd()}${op.stamp ? ` ✅ ${op.today}` : ""}`;
      const base = t?.due || t?.planned, next = t?.rec && nextDate(t.rec, base, op.today);
      if (next) {
        const shift = base ? diffDays(next, base) : 0;
        let nl = `${m[1]}- [ ] ${m[3].trimEnd()}`;
        nl = t.due ? nl.replace(/(📅\uFE0F?\s*)\d{4}-\d{2}-\d{2}/u, `$1${next}`) : t.planned ? nl : `${nl} 📅 ${next}`;
        if (t.planned) nl = nl.replace(/(⏳\uFE0F?\s*)\d{4}-\d{2}-\d{2}/u, `$1${addDays(t.planned, shift)}`);
        const kids = lines.slice(i + 1, blockEnd(lines, i)).map((l) => l.replace(/^(\s*- )\[[xX]\]/, "$1[ ]").replace(/\s*✅\uFE0F?\s*\d{4}-\d{2}-\d{2}/u, ""));
        lines.splice(i, 0, nl, ...kids);
      }
      return end();
    }
    case "replace": { const i = locate(lines, op); if (i < 0) return null; lines[i] = op.with; return end(); }
    case "remove": { const i = locate(lines, op); if (i < 0) return null; lines.splice(i, blockEnd(lines, i) - i); return end(); }
    case "add": addTo(lines, op.heading, op.lines); return end();
    case "list": { // ajout à la fin d'un fichier sans section (courses, inbox)
      while (lines.length && !lines.at(-1).trim()) lines.pop();
      if (op.gap && lines.length && lines.at(-1).startsWith(">")) lines.push("");
      lines.push(op.line, "");
      return end();
    }
    case "clear": { // retire les articles cochés
      for (let i = lines.length - 1; i >= 0; i--) if (/^\s*- \[[xX]\]/.test(lines[i])) lines.splice(i, blockEnd(lines, i) - i);
      return end();
    }
    case "answer": {
      const r = section(lines, `### ${op.title}`);
      if (!r) return null;
      const i = lines.findIndex((l, k) => k > r[0] && k < r[1] && l.startsWith("💬"));
      if (i < 0) return null;
      lines[i] = `💬 ${clean(op.text)}`.trimEnd();
      return end();
    }
    case "day": { // habitude : une ligne par jour, la plus récente en haut
      const r = section(lines, op.heading);
      if (!r && !op.val) return text;
      if (!r) { addTo(lines, op.heading, [dayLine(op)]); return end(); }
      for (let i = r[1] - 1; i > r[0]; i--) if (lines[i].startsWith(`- ${op.date}`)) { lines.splice(i, 1); r[1]--; }
      if (!op.val) return end();
      let i = r[0] + 1;
      while (i < r[1] && !(DAYLINE.test(lines[i]) && lines[i].match(DAYLINE)[1] < op.date)) i++;
      if (i < r[1]) lines.splice(i, 0, dayLine(op));
      else {
        let last = r[1]; while (last > r[0] + 1 && !lines[last - 1].trim()) last--;
        lines.splice(last, r[1] - last, ...(last === r[0] + 1 ? [""] : []), dayLine(op), "");
      }
      return end();
    }
    case "days": { // une période entière, bornes comprises
      let out = text;
      for (let d = op.from, n = 0; d <= op.to && n < 366; d = addDays(d, 1), n++) out = applyOp(out, { op: "day", heading: op.heading, date: d, val: op.val });
      return out;
    }
  }
  throw new Error("Modification inconnue : " + op.op);
}
const DAYLINE = /^- (\d{4}-\d{2}-\d{2})(?:\s*:\s*(\d+) min)?/;
const dayLine = (op) => `- ${op.date}${typeof op.val === "number" ? ` : ${op.val} min` : ""}`;

/** Habitudes : une section `##` par hobby → { nom: { date: minutes | true } }. */
export function parseHabits(text) {
  const out = []; let cur;
  for (const l of text.split("\n")) {
    let m;
    if ((m = l.match(/^## (.*)/))) out.push((cur = { name: m[1].trim(), days: {} }));
    else if (cur && (m = l.match(DAYLINE))) cur.days[m[1]] = m[2] ? +m[2] : true;
  }
  return out;
}
/** Objectif d'une semaine (lundi donné), réduit au prorata des jours d'absence. 0 = semaine sans objectif. */
export function weekGoal(goal, away, mon) {
  const here = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).filter((d) => !away[d]).length;
  return here === 7 ? goal : Math.min(here, Math.round((goal * here) / 7));
}
/** Jours regroupés en périodes continues, de la plus ancienne à la plus récente. */
export function ranges(days) {
  const out = [];
  for (const d of Object.keys(days).sort()) { const l = out.at(-1); if (l && addDays(l.to, 1) === d) l.to = d; else out.push({ from: d, to: d }); }
  return out;
}
/** Jours d'affilée ; aujourd'hui peut encore être vide sans casser la série. */
export function streak(days, today) {
  let d = days[today] ? today : addDays(today, -1), n = 0;
  while (days[d]) { n++; d = addDays(d, -1); }
  return n;
}

export const SCALES = "## Gammes et progressions";
export const STAGES = ["Pas commencé", "Déchiffrage", "Mains ensemble", "Au tempo", "Su par cœur"];
/** Morceaux : `- Titre — Compositeur · Étape`. */
export function parsePieces(text) {
  const lines = text.split("\n"), r = section(lines, "## Morceaux");
  if (!r) return [];
  return lines.slice(r[0], r[1]).flatMap((raw, k) => {
    const m = raw.match(/^- (.+?)(?: — (.+?))?(?: · (.+))?$/);
    const [stage, key = ""] = (m?.[3] || "").split(" · ").map((x) => x.trim());
    return m ? [{ raw, n: r[0] + k, title: m[1], by: m[2] || "", stage: Math.max(0, STAGES.indexOf(stage)), key }] : [];
  });
}
export const pieceLine = (p) => `- ${clean(p.title)}${clean(p.by) ? ` — ${clean(p.by)}` : ""} · ${STAGES[p.stage]}${clean(p.key || "") ? ` · ${clean(p.key)}` : ""}`;

/** Gammes : `- C major : C – G7 – F`, les accords sont facultatifs. */
export function parseScales(text) {
  const lines = text.split("\n"), r = section(lines, SCALES);
  if (!r) return [];
  return lines.slice(r[0], r[1]).flatMap((raw, k) => {
    const m = raw.match(/^- ([^:]+?)\s*(?::\s*(.*))?$/);
    return m ? [{ raw, n: r[0] + k, name: m[1], chords: (m[2] || "").trim() }] : [];
  });
}
export const scaleLine = (s) => `- ${clean(s.name).replace(/\s*:\s*/g, " ")}${clean(s.chords) ? ` : ${clean(s.chords)}` : ""}`;

/** Questions et suggestions : blocs `### titre` avec une ligne ❓ ou 💡 et une réponse 💬. */
export function parseAsks(text) {
  return text.split(/^### /m).slice(1).map((b) => {
    const l = b.split("\n"), q = l.filter((x) => /^(❓|💡)/u.test(x)).map((x) => x.replace(/^(❓|💡)\uFE0F?\s*/u, "")).join(" ");
    const a = l.find((x) => x.startsWith("💬"));
    return { title: l[0].trim(), q, idea: l.some((x) => x.startsWith("💡")), date: (b.match(/\d{4}-\d{2}-\d{2}/) || [])[0] || "", choices: (l.find((x) => /^Choix\s*:/.test(x)) || "").replace(/^Choix\s*:\s*/, "").split("|").map((x) => x.trim()).filter(Boolean), answer: a ? a.slice("💬".length).trim() : null };
  }).filter((x) => x.answer !== null);
}

/** Les sections `##` d'une page, avec leur contenu brut. */
export function sections(text) {
  return text.split(/^## /m).slice(1).map((b) => { const i = (b + "\n").indexOf("\n"); return { title: b.slice(0, i).trim(), body: b.slice(i + 1).trim() }; });
}

/** Course préparée, lue dans une fiche projet : `- **Objectif** : … (80 km)`, `- **Échéance** : date`, section `## Astuces`. */
export function parseRace(text) {
  const field = (k) => (text.match(new RegExp(`^- \\*\\*${k}\\*\\* : *(.*)$`, "mu")) || [])[1] || "";
  return {
    date: (field("Échéance").match(/\d{4}-\d{2}-\d{2}/) || [])[0] || "",
    km: (field("Objectif").match(/(\d+(?:[.,]\d+)?) ?km/) || [])[1] || "",
    tips: (sections(text).find((s) => s.title === "Astuces")?.body || "").split("\n").filter((l) => /^\s*- /.test(l)).map((l) => l.replace(/^\s*- /, "").trim()).filter(Boolean),
  };
}

/** Propriétés simples d'une fiche (valeurs et listes). */
export function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/), o = {};
  if (!m) return o;
  let key;
  const un = (s) => { s = s.trim(); if (/^".*"$/.test(s)) { try { return JSON.parse(s); } catch { return s.slice(1, -1); } } return s.replace(/^'(.*)'$/, "$1").replaceAll("''", "'"); };
  for (const l of m[1].split("\n")) {
    let k;
    if ((k = l.match(/^([\w-]+):\s*(.*)$/))) { key = k[1]; o[key] = k[2] ? un(k[2]) : []; }
    else if (key && (k = l.match(/^\s+- (.*)$/)) && Array.isArray(o[key])) o[key].push(un(k[1]).replace(/^\[\[(.*)\]\]$/, "$1"));
  }
  return o;
}
