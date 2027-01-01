// Interface. Aucune donnée personnelle ici : tout vient du repo privé, y compris les sections (_app/page.json).
import { Store } from "./store.js";
import { iso, addDays, diffDays, monday, parseTasks, editLine, clean, parseHabits, streak, parsePieces, pieceLine, parseScales, scaleLine, SCALES, parseAsks, parseRace, sections, frontmatter, STAGES } from "./core.js";

const S = new Store(), $ = (s, r = document) => r.querySelector(s), root = $("#root"), dlg = $("#dlg");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
const now = () => iso(new Date());
const fmt = (d, o = { day: "numeric", month: "short" }) => { const [y, m, j] = d.split("-").map(Number); return new Date(y, m - 1, j).toLocaleDateString("fr-FR", o); };
const num = (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const hm = (min) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, "0")}`;
const name = (p) => p.split("/").pop().replace(/\.md$/, "").replace(/^[^\p{L}\d]+/u, "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const flat = (s) => s.normalize("NFD").replace(/[^\p{L}\d]/gu, "").toLowerCase();
const ui = { tab: {}, ask: 0, cu: { m: "", s: "", f: "", o: "", p: 0, all: "" } };
let R = []; // éléments affichés, retrouvés par leur numéro au clic
const ref = (x) => R.push(x) - 1;

const F = { asks: ["❓ À clarifier.md", "💡 Suggestions.md"], inbox: "inbox.md", main: "✅ Todo Lists/📋 Main.md" };
const json = (p) => { try { return JSON.parse(S.text(p)); } catch { return null; } };
const conf = () => json("_app/page.json") || { sections: S.files((p) => p.endsWith(".md") && p.split("/").length < 3 && /^\s*- \[ \]/m.test(S.text(p) || "") && p !== F.inbox).map((p, i) => ({ type: "page", titre: name(p), fichier: p, couleur: ["vert", "jaune", "rose", "ciel", "sable"][i % 5], largeur: 6 })) };

// ---------- petit Markdown (texte échappé d'abord, donc jamais de HTML venu des fichiers)
const inline = (s) => esc(s)
  .replace(/(\d) (?=\d{3}(?!\d)|€)/g, "$1\u00a0")
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|\s)\*([^*]+)\*/g, "$1<em>$2</em>").replace(/`([^`]+)`/g, "$1")
  .replace(/(?<![\d/=-])0\d(?: \d\d){4}(?!\d)/g, (t) => `<a href="tel:${t.replace(/ /g, "")}">${t}</a>`);
function markdown(t) {
  let h = "", tb = [], ul = [];
  const flush = () => {
    if (tb.length) {
      const c = tb.map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((x) => x.trim())), body = c.slice(2).filter((r) => r.some(Boolean));
      if (body.length) h += `<div class="tbl"><table><thead><tr>${c[0].map((x) => `<th>${inline(x)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((x) => `<td>${inline(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
      tb = [];
    }
    if (ul.length) { h += `<ul>${ul.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`; ul = []; }
  };
  for (const l of t.split("\n")) {
    if (/^\s*\|/.test(l)) { if (ul.length) flush(); tb.push(l); continue; }
    if (/^\s*- (?!\[)/.test(l)) { if (tb.length) flush(); ul.push(l.replace(/^\s*- /, "")); continue; }
    flush();
    if (/^#+ /.test(l)) h += `<h3>${inline(l.replace(/^#+ /, ""))}</h3>`;
    else if (l.trim() && !/^\s*- \[/.test(l)) h += `<p>${inline(l.replace(/^> ?/, ""))}</p>`;
  }
  flush();
  return h;
}

// ---------- tâches
const isList = (p) => /Groceries|Achats/.test(p);
const tasksOf = (p) => parseTasks(S.text(p) || "", p);
const allTasks = () => S.files((p) => p.endsWith(".md") && !p.startsWith("🎬") && !isList(p) && p !== F.inbox).flatMap(tasksOf);
function when(t) {
  if (t.done) return "";
  if (!t.due) return t.high ? '<em class="late">Priorité</em>' : "";
  const n = diffDays(t.due, now());
  return `<em class="${n < 3 ? "late" : ""}">${n < 0 ? "En retard" : n === 0 ? "Aujourd’hui" : n === 1 ? "Demain" : n < 7 ? `${n} jours` : fmt(t.due, n > 330 ? { month: "short", year: "numeric" } : undefined)}</em>`;
}
const row = (t, src) => {
  const i = ref(t), sub = src ? name(t.path) : t.notes.length ? inline(t.notes[0]) : "";
  return `<div class="t ${t.done ? "done" : ""} ${t.parent && !src ? "sub" : ""}"><button class="ck" data-a="toggle" data-i="${i}" aria-pressed="${t.done}" aria-label="${t.done ? "Décocher" : "Cocher"} : ${esc(t.text)}"></button><div class="tx" data-a="edit" data-i="${i}" role="button" tabindex="0"><b>${inline(t.text)}</b>${sub ? `<small>${sub}</small>` : ""}</div>${when(t)}</div>`;
};
const addForm = (id, act, label, extra = "") => `<form class="add" data-f="${act}" ${extra}><input id="${id}" name="v" aria-label="${esc(label)}" placeholder="${esc(label)}" autocomplete="off" enterkeyhint="done"><button>Ajouter</button></form>`;
const tabs = (key, names) => `<div class="tabs" role="group">${names.map((n, i) => `<button data-a="tab" data-k="${esc(key)}" data-i="${i}" aria-pressed="${(ui.tab[key] || 0) === i}">${esc(n)}</button>`).join("")}</div>`;
const at = (key, max) => Math.min(ui.tab[key] || 0, Math.max(0, max - 1));
const recent = (t) => !t.done || (t.doneOn && t.doneOn === now());

const check = (t, i) => `<button class="ck" data-a="toggle" data-i="${i}" aria-pressed="${t.done}" aria-label="${t.done ? "Décocher" : "Cocher"} : ${esc(t.text)}"></button>`;
// en haut de page, l'essentiel : sans parenthèses ni précision après un tiret (le texte complet reste dans la fenêtre de la tâche)
const brief = (x) => x.replace(/\s+—\s.*$/, "").replace(/\s*\([^)]*\)/g, "").trim() || x;
// catégories = sections de la page ; le reste va dans « Divers » (Main) ou sous le nom de son fichier
const groups = () => {
  const g = new Map(), secs = conf().sections, put = (k, name, color, to, t) => { if (!g.has(k)) g.set(k, { name, color, to, l: [] }); g.get(k).l.push(t); };
  const own = (s, p) => (s.type === "page" ? [s.fichier, ...(s.aussi || [])].includes(p) : s.type === "course" ? p === s.objectif : s.type === "echeances" && s.dossier && p.startsWith(s.dossier + "/"));
  const all = allTasks().filter((t) => recent(t) && (!t.parent || t.due));
  for (const s of secs) for (const t of s.type === "courses" ? tasksOf(s.fichier) : all.filter((t) => own(s, t.path))) put(s.titre, s.dossier ? name(s.dossier) : s.titre, s.couleur, flat(s.titre), t);
  for (const t of all) if (!secs.some((s) => own(s, t.path))) put(t.path, t.path === F.main ? "Divers" : name(t.path), "gris", "", t);
  return [...g.values()];
};

// « La route » : un sommet par semaine de course, puis les semaines qui restent jusqu'au jour de la course
let road = null; // données du dessin, refait à chaque changement de largeur
const TOWER = '<path d="M48.5 0h3L54 60C57 100 66 140 92 196H70C66 172 58 162 50 162S34 172 30 196H8C34 140 43 100 46 60Z"/><path d="M36 92h28v6H36zM23 138h54v8H23z"/><path d="M50 106l8 30H42z" fill="#ffb08f"/>';
const FLAG = '<path d="M46 20h8v176h-8z"/><path d="M54 24c20-12 34 12 56 0v52c-22 12-36-12-56 0z"/>';
const ARRIVALS = { "tour-eiffel": TOWER };
function drawRoad() {
  const el = $("#pan"); if (!el || !road) return;
  const w = el.clientWidth, h = el.clientHeight, small = w < 640; if (!w) return;
  const ws = road.weeks.slice(small ? -5 : 0), n = ws.length, left = road.left, end = left >= 0 ? (small ? 104 : 200) : 0; // place gardée pour l'arrivée
  const u = Math.max((w - end - 12) / (n + Math.min(Math.max(left, 0), 12)), Math.min(small ? 28 : 44, (w - end - 12) / n)), skip = Math.ceil(46 / u), f = left > 0 ? (w - end - 12 - u * n) / left : 0;
  const g = h - 34, max = Math.max(1, ...ws.map((x) => x.km)), H = h * 0.52, X = (i) => 12 + (i < n ? u * (i + 0.5) : u * n + f * (i - n + 0.5)), Y = (km) => g - (km / max) * H;
  let px = 0, py = Y(ws[0].km / 2), p = `M0 ${h}V${py}`;
  ws.forEach((x, i) => { // vallée à mi-hauteur du plus petit des deux sommets voisins
    const cx = X(i), y = Y(x.km), vx = cx + u / 2, vy = i === n - 1 ? g : Y(Math.min(x.km, ws[i + 1].km) / 2);
    p += `C${px + u * 0.22} ${py} ${cx - u * 0.2} ${y} ${cx} ${y}S${vx - u * 0.22} ${vy} ${vx} ${vy}`; px = vx; py = vy;
  });
  const dots = Array.from({ length: Math.max(left, 0) }, (_, i) => `<circle cx="${X(n + i)}" cy="${g - 9}" r="3.5" opacity=".55"/>`).join("");
  let lx = X(n - 1), months = "";
  for (let i = 0; i < left; i++) { const m = addDays(ws[n - 1].m, 7 * (i + 1)), x = X(n + i); if (+m.slice(8) <= 7 && x - lx > 42) { months += `<text class="x" x="${x}" y="${h - 10}">${fmt(m, { month: "short" })}</text>`; lx = x; } }
  const th = small ? 115 : 150, tx = w - (small ? 46 : 104), k = th / 196;
  const goal = left >= 0 ? `<circle cx="${tx}" cy="${g - th * 0.42}" r="${th * 0.56}" fill="#ffb08f"/><g transform="translate(${tx - 50 * k} ${g - 194 * k}) scale(${k})">${ARRIVALS[road.goal] || FLAG}</g>` : "";
  el.innerHTML = `${goal}<path d="${p}H${w + 2}V${h}Z"/>${dots}${months}${ws.map((x, i) => `<g data-info="${esc(x.info)}" role="button" tabindex="0" aria-label="${esc(x.info)}"><rect x="${X(i) - u / 2}" width="${u}" height="${h}" fill="transparent"/>${x.km ? `<text x="${X(i)}" y="${Y(x.km) - (i === n - 1 ? 16 : 9)}">${Math.round(x.km)}</text>` : ""}${i === n - 1 ? `<circle cx="${X(i)}" cy="${Y(x.km)}" r="7" fill="#fff"/>` : ""}${(n - 1 - i) % skip ? "" : `<text class="x" x="${X(i)}" y="${h - 10}">${fmt(x.m, { day: "numeric", month: "numeric" })}</text>`}</g>`).join("")}`;
}
const roadSize = new ResizeObserver(drawRoad);

// ---------- sections
const V = {
  // tâches datées à gauche, les autres par catégorie à droite
  aujourdhui() {
    const today = now(), g = groups(), LIM = 8, all = at("dates", 2);
    const dated = g.flatMap((c) => c.l.filter((t) => t.due).map((t) => ({ t, c }))).sort((a, b) => a.t.due.localeCompare(b.t.due) || b.t.high - a.t.high);
    const day = ({ t, c }) => {
      const i = ref(t), n = diffDays(t.due, today), soon = t.done ? "" : n < 0 ? "en retard" : n === 0 ? "aujourd’hui" : n === 1 ? "demain" : n < 7 ? `dans ${n} jours` : n > 330 ? t.due.slice(0, 4) : "";
      return `<div class="ag ${t.done ? "done" : t.high || n < 7 ? "u" : ""}"><time datetime="${esc(t.due)}">${+t.due.slice(8)}<span>${fmt(t.due, { month: "short" })}</span></time><div class="tx" data-a="edit" data-i="${i}" role="button" tabindex="0"><b>${inline(brief(t.text))}</b><small><i class="dt l-${esc(c.color)}"></i>${esc([c.name, soon].filter(Boolean).join(", "))}</small></div>${check(t, i)}</div>`;
    };
    const cats = g.map((c) => ({ ...c, l: c.l.filter((t) => !t.due).sort((a, b) => a.done - b.done || b.high - a.high) })).filter((c) => c.l.length);
    const task = (t) => { const i = ref(t); return `<div class="t ${t.done ? "done" : ""}">${check(t, i)}<div class="tx" data-a="edit" data-i="${i}" role="button" tabindex="0"><b>${inline(brief(t.text))}</b>${t.high && !t.done ? '<small class="late">Priorité</small>' : ""}</div></div>`; };
    return `<div class="hd"><h1>${cap(fmt(today, { weekday: "long", day: "numeric", month: "long" }))}</h1>${habitsToday()}</div>
    <div class="todo ${dated.length && cats.length ? "" : "solo"}">${dated.length ? `<div><h2 class="l-ink">Avec une date</h2>${dated.slice(0, all ? undefined : LIM).map(day).join("")}${dated.length > LIM ? `<button class="lk" data-a="tab" data-k="dates" data-i="${all ? 0 : 1}">${all ? "Réduire" : `Tout voir (${dated.length})`}</button>` : ""}</div>` : ""}
    ${cats.length ? `<div class="cats">${cats.map((c) => { const max = c.to && c.l.length > LIM ? LIM - 1 : c.l.length; return `<div><h2 class="l-${esc(c.color)}">${esc(c.name)}</h2>${c.l.slice(0, max).map(task).join("")}${c.l.length > max ? `<a class="more" href="#s-${c.to}">Voir les ${c.l.length - max} autres</a>` : ""}</div>`; }).join("")}</div>` : ""}${dated.length || cats.length ? "" : "<p class='mut'>Rien à faire. Profite !</p>"}</div>`;
  },
  // notes en cours de tri et questions de Claude ; rien à dire, rien à afficher
  messages() {
    const inbox = (S.text(F.inbox) || "").split("\n").filter((l) => l.trim() && !/^[>#]/.test(l)).length + S.paths.filter((p) => p.startsWith("inbox/") && !p.endsWith(".gitkeep")).length;
    return `${inbox ? `<p class="sorting">${inbox} ${inbox > 1 ? "notes" : "note"} en cours de tri par Claude</p>` : ""}${asks()}`;
  },
  course(s) {
    const d = json(s.fichier);
    if (!d?.sorties?.length) return `<div class="empty"><h2>${esc(s.titre)}</h2><p>Aucune sortie importée pour l’instant.</p></div>`;
    const runs = [...d.sorties].sort((a, b) => a.date.localeCompare(b.date)), last = runs.at(-1), t = now(), w0 = monday(t), ago = diffDays(t, last.date);
    const count = (r) => `${r.length} ${r.length > 1 ? "sorties" : "sortie"}`;
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const m = addDays(w0, 7 * (i - 7)), r = runs.filter((x) => monday(x.date) === m), km = r.reduce((a, x) => a + x.km, 0);
      return { m, r, km, info: `Semaine du ${fmt(m, { day: "numeric", month: "long" })} : ${r.length ? `${num(km)} km en ${count(r)} (${r.map((x) => num(x.km)).join(" + ")})` : "pas de sortie"}` };
    });
    const cur = weeks.at(-1), text = s.objectif && S.text(s.objectif), r = text ? parseRace(text) : null, n = r?.date ? diffDays(r.date, t) : -1;
    road = { weeks, goal: s.arrivee, left: n < 0 ? -1 : Math.max(0, diffDays(monday(r.date), w0) / 7 - 1) };
    const base = cur.r.length ? `Cette semaine : ${cur.r.map((x) => `${fmt(x.date, { weekday: "long" })} ${num(x.km)} km`).join(", ")}` : "Pas encore de sortie cette semaine";
    // onglets : astuces, un par bloc d'entraînement (« Renfo, 2 fois par semaine » → « Renfo »), records
    const line = (a, b, more) => `<li><span>${a}${more ? `<small>${more}</small>` : ""}</span>${b ? `<b>${b}</b>` : ""}</li>`;
    const pages = [
      ...(r?.tips.length ? [["Astuces", `<ul>${r.tips.map((x) => line(inline(x))).join("")}</ul>`]] : []),
      ...(r?.training || []).map((b) => { const [title, ...more] = b.title.split(", "), note = [cap(more.join(", ")), b.note].filter(Boolean).join(". "); return [title, `${note ? `<p>${inline(note)}</p>` : ""}<ul>${b.items.map((x) => line(inline(x.name), inline(x.dose), inline(x.more))).join("")}</ul>`]; }),
      ...(d.records?.length ? [["Records", `<ul>${d.records.map((x) => line(`${esc(x.nom)}, ${fmt(x.date, { month: "long" })}`, esc(x.temps))).join("")}</ul>`]] : []),
    ], key = `${s.titre}/prep`, k = at(key, pages.length);
    return `<div class="sky"><div><h2>${esc(s.titre)}</h2><div class="big">${cur.km ? num(cur.km) : 0}<span>km</span></div><p>cette semaine${cur.r.length ? `, en ${count(cur.r)}` : ""}</p></div>${n >= 0 ? `<div><h2>${esc(name(s.objectif))}</h2><div class="big">${n ? `${n}<span>${n > 1 ? "jours" : "jour"}</span>` : "Jour J"}</div><p>${esc([r.km && `${r.km} km`, fmt(r.date, { weekday: "long", day: "numeric", month: "long" })].filter(Boolean).join(", "))}</p></div>` : ""}</div>
    <svg id="pan" role="group" aria-label="Kilomètres par semaine"></svg>
    <div class="ground"><p id="info" data-base="${esc(base)}" aria-live="polite">${esc(base)}</p>
    <div><h3>Dernière sortie</h3><div class="run"><div><div class="big">${num(last.km)}<span>km</span></div><p>${ago === 0 ? "Aujourd’hui" : ago === 1 ? "Hier" : cap(fmt(last.date, { weekday: "long", day: "numeric", month: "long" }))}<br>${esc(last.allure)}<br>«&nbsp;${esc(last.nom)}&nbsp;»</p></div>${d.trace ? `<svg viewBox="${esc(d.trace.boite)}" role="img" aria-label="Tracé de la dernière sortie"><path d="${esc(d.trace.chemin)}"/></svg>` : ""}</div><small>Données Strava du ${fmt(d.maj, { day: "numeric", month: "long" })}</small></div>
    ${text ? `<div><h3>À faire</h3>${tasksOf(s.objectif).filter(recent).map((x) => row(x)).join("")}${addForm("fcourse", "task", "Ajouter une tâche", `data-p="${esc(s.objectif)}" data-g="${esc(s.tag || "")}"`)}</div>` : ""}
    ${pages.length ? `<div class="prep">${tabs(key, pages.map((x) => x[0]))}${pages[k][1]}</div>` : ""}</div>`;
  },
  piano(s) {
    const h = habits().find((x) => x.name === s.habitude), days = h?.days || {}, away = awayDays(s.habitude), t = now(), list = Array.from({ length: 28 }, (_, i) => addDays(t, i - 27));
    const played = list.filter((d) => days[d]), min = played.reduce((a, d) => a + (typeof days[d] === "number" ? days[d] : 0), 0), ps = parsePieces(S.text(s.fichier) || "").sort((a, b) => (a.stage === 4) - (b.stage === 4)), sc = parseScales(S.text(s.fichier) || "");
    const inKey = (p, x) => p.key && flat(p.key) === flat(x.name), solo = ps.filter((p) => p.stage < 4 || !sc.some((x) => inKey(p, x))), pr = (p) => ref({ ...p, path: s.fichier });
    const plural = (n, a, b) => (n > 1 ? b : a);
    const stats = [[played.length, `${plural(played.length, "jour joué", "jours joués")} sur 28`], [streak(days, t), plural(streak(days, t), "jour d’affilée", "jours d’affilée")], ...(min ? [[hm(min), "au total"]] : []), [ps.filter((p) => p.stage === 4).length, plural(ps.filter((p) => p.stage === 4).length, "morceau su", "morceaux sus")]];
    return `<div class="top"><h2>${esc(s.titre)}</h2></div><div class="pg">${stats.map((x) => `<div><b>${x[0]}</b>${x[1]}</div>`).join("")}<button class="cta" data-a="day" data-h="${esc(s.habitude)}" data-d="${t}">${days[t] ? `Joué aujourd’hui${typeof days[t] === "number" ? `, ${days[t]} min` : ""}` : "J’ai joué aujourd’hui"}</button></div>
    <div id="keys">${list.map((d, i) => { const v = days[d], lab = `${fmt(d, { day: "numeric", month: "long" })} : ${v ? (v === true ? "joué" : `${v} min`) : away[d] ? `pas possible, ${awayName()}` : "pas joué"}`; return `<button class="key ${[0, 1, 3, 4, 5].includes(i % 7) ? "bk" : ""} ${d === t ? "now" : ""} ${!v && away[d] ? "off" : ""}" data-a="pick" data-h="${esc(s.habitude)}" data-d="${d}" aria-label="${esc(lab)}" title="${esc(lab)}"><span class="f" style="height:${v ? (v === true ? 48 : 20 + (Math.min(v, 60) / 60) * 76) : 0}%"></span><span class="n">${+d.slice(8)}</span></button>`; }).join("")}</div>
    ${solo.length ? `<div class="pieces">${solo.map((p) => `<button data-a="piece" data-i="${pr(p)}"><b>${esc(p.title)}</b><small>${esc([p.by, p.key].filter(Boolean).join(", "))}</small><span class="steps">${[1, 2, 3, 4].map((n) => `<i class="${n <= p.stage ? "y" : ""}"></i>`).join("")}</span><small>${STAGES[p.stage]}</small></button>`).join("")}</div>` : ""}
    ${sc.length ? `<div class="lines"><div class="lh" aria-hidden="true"><span>Progression</span><span>Gamme</span><span>Morceaux</span></div>${sc.map((x) => { const l = ps.filter((p) => inKey(p, x)); return `<div class="ln"><button class="ch" data-a="scale" data-i="${ref({ ...x, path: s.fichier })}" aria-label="Modifier ${esc(x.name)}">${x.chords ? `<span>${x.chords.split(/\s+[–-]\s+/).map((c) => `<i>${esc(c)}</i>`).join("")}</span>` : "<span></span>"}<b>${esc(x.name)}</b></button><div class="ti">${l.map((p) => `<button data-a="piece" data-i="${pr(p)}">${esc(p.title)}${p.stage < 4 ? ` <small>${STAGES[p.stage]}</small>` : ""}</button>`).join("") || "<small>Rien pour le moment</small>"}</div></div>`; }).join("")}</div>` : ""}
    <div class="two">${addForm("fpiece", "piece", "Ajouter un morceau", `data-p="${esc(s.fichier)}"`)}${addForm("fscale", "scale", "Ajouter une gamme", `data-p="${esc(s.fichier)}"`)}</div>`;
  },
  habitudes(s) {
    const t = now(), list = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
    const rows = [...auto(), ...habits()], legend = rows.some((h) => { const a = awayDays(h.name); return list.some((d) => a[d] && !h.days[d]); }) ? `<p class="offl"><i></i>Pas possible, ${esc(awayName())}</p>` : "";
    return `<div class="top"><h2>${esc(s.titre)}</h2></div>${rows.map((h) => { const away = awayDays(h.name); return `<div class="hab"><div><b>${esc(h.name)}</b><small>${(() => { const n = list.filter((d) => h.days[d]).length, k = streak(h.days, t); return `${n} ${n > 1 ? "jours" : "jour"} sur 14${k > 1 ? `, ${k} d’affilée` : ""}${h.auto ? ", depuis Strava" : ""}`; })()}</small></div><div class="dots">${list.map((d) => { const v = h.days[d], off = !v && away[d], lab = `${h.name}, ${fmt(d, { day: "numeric", month: "long" })} : ${v ? "fait" : off ? `pas possible, ${awayName()}` : "pas fait"}`, cl = v ? "y" : off ? "off" : ""; return h.auto ? `<span class="${cl}" title="${esc(lab)}">${+d.slice(8)}</span>` : `<button class="${cl}" data-a="pick" data-h="${esc(h.name)}" data-d="${d}" aria-label="${esc(lab)}" title="${esc(lab)}">${+d.slice(8)}</button>`; }).join("")}</div></div>`; }).join("")}${legend}${addForm("fhab", "habit", "Ajouter un hobby à suivre")}`;
  },
  page(s) {
    const ts = [s.fichier, ...(s.aussi || [])].flatMap(tasksOf).filter(recent), first = s.fichier, info = s.infos === false ? [] : sections(S.text(first) || "").filter((x) => !/^(Todo|Tâches|Cette semaine)$/.test(x.title)).map((x) => ({ ...x, h: markdown(x.body) })).filter((x) => x.h);
    const k = at(s.titre, info.length), pic = PICS[s.illustration] || "";
    return `${pic}<div class="${pic ? "pad" : ""}"><div class="top"><h2>${esc(s.titre)}</h2></div><div class="${info.length && s.largeur > 5 ? "cols" : ""}"><div>${ts.map((t) => row(t)).join("") || "<p class='mut'>Rien à faire ici.</p>"}${addForm("fp" + flat(s.titre), "task", "Ajouter une tâche", `data-p="${esc(first)}" data-g="${esc(s.tag || "")}"`)}</div>${info.length ? `<div class="info">${info.length > 1 ? tabs(s.titre, info.map((x) => x.title.replace(/^[^\p{L}\d]+/u, ""))) : `<h3>${esc(info[0].title)}</h3>`}${info[k].h}</div>` : ""}</div></div>`;
  },
  courses(s) {
    const ts = tasksOf(s.fichier), left = ts.filter((t) => !t.done).length;
    return `<div class="top"><h2>${esc(s.titre)}</h2><b>${left ? `${left} à prendre` : "Tout est pris"}</b></div><div class="gl">${ts.map((t) => `<button class="t ${t.done ? "done" : ""}" data-a="toggle" data-i="${ref(t)}" aria-pressed="${t.done}"><i class="ck"></i><b>${esc(t.text)}</b></button>`).join("")}</div>${ts.length > left ? `<button class="lk" data-a="clear" data-p="${esc(s.fichier)}">Retirer les articles cochés</button>` : ""}${addForm("fcourses", "item", "Ajouter un article", `data-p="${esc(s.fichier)}"`)}`;
  },
  envies(s) {
    const c = sections(S.text(s.fichier) || ""), k = at("envies", c.length), h = c[k]?.title;
    return `<div class="top"><h2>${esc(s.titre)}</h2></div>${tabs("envies", c.map((x) => x.title.replace(/^[^\p{L}\d]+/u, "").replace(/ &.*/, "")))}${tasksOf(s.fichier).filter((t) => t.h2 === h).map((t) => row(t)).join("")}${h ? addForm("fenvies", "wish", "Ajouter ici", `data-p="${esc(s.fichier)}" data-s="${esc(h)}"`) : ""}`;
  },
  echeances(s) {
    const own = s.dossier ? S.files((p) => p.startsWith(s.dossier + "/") && p.endsWith(".md")).flatMap(tasksOf) : [];
    const dated = allTasks().filter((t) => !t.done && t.due).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 7), rest = own.filter((t) => !t.due && recent(t));
    return `<div class="top"><h2>${esc(s.titre)}</h2></div>${dated.map((t) => `<div class="ech" data-a="edit" data-i="${ref(t)}" role="button" tabindex="0"><time>${+t.due.slice(8)}<span>${fmt(t.due, { month: "short" })}</span></time><div><b>${inline(t.text)}</b><small>${esc(name(t.path))}</small></div></div>`).join("") || "<p>Aucune échéance.</p>"}${rest.map((t) => row(t)).join("")}`;
  },
  culture(s) {
    const all = S.files((p) => p.startsWith(s.dossier + "/") && p.split("/").length > 2).map(work).filter((f) => f.type && f.titre);
    if (!all.length) return `<div class="top"><h2>${esc(s.titre)}</h2></div><p>Chargement des fiches…</p>`;
    const c = ui.cu, media = MEDIA.map(([n, ...t]) => ({ n, l: all.filter((f) => t.includes(f.type)) })).filter((m) => m.l.length);
    const other = all.filter((f) => !MEDIA.some((x) => x.includes(f.type, 1)));
    if (other.length) media.push({ n: "Autres", l: other });
    const m = media.find((x) => x.n === c.m) || media[0], st = [["À découvrir", "à découvrir"], ["En cours", "en cours"], ["Terminés", "terminé"]].map(([n, v]) => ({ n, l: m.l.filter((f) => f.statut === v) })).filter((x) => x.l.length);
    if (!st.length) st.push({ n: "Tout", l: m.l });
    const cur = st.find((x) => x.n === c.s) || st[0], find = cur.n === "À découvrir";
    // filtres : seulement ceux qui servent (ni vides, ni communs à toutes les fiches)
    const count = {}; for (const f of cur.l) for (const g of [f.genres].flat()) if (g?.length) count[g] = (count[g] || 0) + 1;
    const filters = [["Sur mes abonnements", (f) => f.sur_mes_abos?.length], ["Moins de 1 h 40", (f) => +f.duree > 0 && +f.duree <= 100], ["Recommandés", (f) => f.recommande_par?.length], ["Coups de cœur", (f) => !find && +f.ma_note >= 8], ...Object.entries(count).filter((x) => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g]) => [g, (f) => [f.genres].flat().includes(g)])]
      .map(([n, t]) => ({ n, l: cur.l.filter(t) })).filter((x) => x.l.length && x.l.length < cur.l.length);
    const flt = filters.find((x) => x.n === c.f), by = (k) => (a, b) => String(b[k] || "").localeCompare(String(a[k] || "")), note = (k) => (a, b) => (+b[k] || 0) - (+a[k] || 0);
    const list = [...(flt || cur).l].sort(find ? (c.o === "note" ? note("note_imdb") : (a, b) => String(a.priorite || "P9").localeCompare(String(b.priorite || "P9")) || by("ajoute_le")(a, b)) : c.o === "note" ? note("ma_note") : by("termine_le"));
    const idea0 = find && list.length > 1;
    const sortable = list.some((f) => +f[find ? "note_imdb" : "ma_note"]);
    const btn = (k, v, n, on) => `<button data-a="cu" data-k="${k}" data-v="${esc(v)}" aria-pressed="${on}">${n}</button>`;
    const pick = (k, label, opts, val) => `<select id="cu-${k}" data-c="${k}" aria-label="${label}" class="${val ? "on" : ""}">${opts.map(([v, n]) => `<option value="${esc(v)}" ${v === val ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
    const book = m.n === "Livres", few = book ? 12 : idea0 ? 10 : 14, max = c.all ? list.length : few, seed = [...now()].reduce((a, x) => a * 31 + x.charCodeAt(), 7) >>> 0, idea = idea0 ? list[(seed + c.p) % list.length] : null;
    return `<div class="top"><h2>${esc(s.titre)}</h2></div><div class="media" role="group" aria-label="Média">${media.map((x) => { const n = x.l.filter((f) => f.statut === "à découvrir").length; return btn("m", x.n, `${x.n}${n ? ` <small>${n}</small>` : ""}`, x === m); }).join("")}</div>
    <div class="${idea ? "cu" : ""}">${idea ? `<div class="idea"><h3>L’idée du moment</h3>${book && !cover(idea) ? "" : poster(idea)}<div${book && !cover(idea) ? ` class="solo"` : ""}><b class="ti">${esc(idea.titre)}</b><p>${esc([one(idea.createurs), one(idea.annee), long(idea.duree)].filter(Boolean).join(", "))}</p>${idea.genres?.length ? `<p>${esc([idea.genres].flat().slice(0, 3).join(", "))}</p>` : ""}${+idea.note_imdb ? `<p>${esc(idea.note_imdb.replace(".", ","))}/10 sur IMDb</p>` : ""}${where(idea) ? `<p><strong>${esc(where(idea))}</strong></p>` : ""}${idea.recommande_par?.length ? `<p>Conseillé par ${esc([idea.recommande_par].flat().join(", "))}</p>` : ""}</div><div class="btns"><button class="cta" data-a="cu" data-k="p" data-v="${c.p + 1}">Une autre idée</button><button class="lk" data-a="work" data-i="${ref(idea)}">Voir la fiche</button></div></div>` : ""}
    <div><div class="bar"><div class="seg" role="group" aria-label="État">${st.map((x) => btn("s", x.n, `${x.n} <small>${x.l.length}</small>`, x === cur)).join("")}</div><div class="sels">${filters.length ? pick("f", "Filtrer", [["", book ? "Tous les livres" : "Tout"], ...filters.map((x) => [x.n, `${x.n} (${x.l.length})`])], flt?.n || "") : ""}${sortable ? pick("o", "Trier", [["", find ? "Récents" : "Par date"], ["note", "Mieux notés"]], c.o) : ""}</div></div>
    ${book ? notebook(list.slice(0, max), !find && c.o !== "note" && cur.n === "Terminés") : `<div class="wall ${c.all ? "" : "few"}">${list.slice(0, max).map((f) => `<button class="po" data-a="work" data-i="${ref(f)}">${poster(f, find && [f.sur_mes_abos].flat()[0])}<b>${esc(f.titre)}</b><small>${esc(line(f, find))}</small></button>`).join("")}</div>`}${list.length > (book ? few : 9) ? `<button class="lk ${list.length > few ? "" : "narrow"}" data-a="cu" data-k="all" data-v="${c.all ? "" : 1}">${c.all ? "Réduire" : `Tout voir (${list.length})`}</button>` : ""}</div></div>`;
  },
};
const KIND = { serie: "Série", bd: "BD", jeu: "Jeu vidéo" };
const MEDIA = [["Films", "film"], ["Séries", "serie"], ["Livres", "livre", "bd"], ["Podcasts", "podcast"], ["Jeux", "jeu"], ["Spectacles", "spectacle"], ["Concerts", "concert"], ["Expos", "exposition"]];
const works = new Map(); // fiches déjà lues, relues seulement si leur texte change
const work = (p) => { const t = S.text(p) || "", w = works.get(p); if (w?.t === t) return w.f; const f = { ...frontmatter(t), path: p }; works.set(p, { t, f }); return f; };
const one = (x) => String([x].flat()[0] || ""), long = (m) => (+m ? (m < 60 ? `${+m} min` : hm(+m)) : "");
const where = (f) => (f.sur_mes_abos?.length ? `Inclus : ${[f.sur_mes_abos].flat().join(", ")}` : f.streaming?.length ? `En streaming : ${[f.streaming].flat().slice(0, 2).join(", ")}` : +f.location_des ? `En location dès ${(+f.location_des).toFixed(2).replace(".", ",")} €` : "");
const line = (f, find) => (find ? [long(f.duree), +f.note_imdb ? `IMDb ${String(f.note_imdb).replace(".", ",")}` : "", !+f.note_imdb ? one(f.createurs) : ""].filter(Boolean).slice(0, 2).join(", ") : [+f.ma_note ? `${String(f.ma_note).replace(".", ",")}/10` : "", /^\d{4}-\d\d-\d\d$/.test(f.termine_le) ? fmt(f.termine_le, { month: "short", year: "numeric" }) : ""].filter(Boolean).join(", ")) || one(f.createurs);
const HUES = [["#ffd53d", "#2a1f00"], ["#ff5a2b", "#1c0a04"], ["#ffc3dc", "#3d0820"], ["#c5e3ff", "#06264a"], ["#16161c", "#fff"]];
const cover = (f) => typeof f.couverture === "string" && /^https:/.test(f.couverture);
// carnet de lecture : une ligne par livre, groupées par année de fin de lecture
const notebook = (l, years) => {
  const rows = (x) => `<div class="bks">${x.map((f) => { const n = +f.ma_note; return `<button class="bk" data-a="work" data-i="${ref(f)}"><span><b>${esc(f.titre)}</b><small>${esc([f.createurs].flat().filter(Boolean).join(", "))}</small></span>${n ? `<em class="${n >= 8 ? "top8" : ""}" aria-label="Ma note : ${esc(String(f.ma_note).replace(".", ","))} sur 10">${esc(String(f.ma_note).replace(".", ","))}</em>` : ""}</button>`; }).join("")}</div>`;
  if (!years) return rows(l);
  const g = new Map(); for (const f of l) { const y = /^\d{4}/.exec(f.termine_le || "")?.[0] || "Sans date"; g.set(y, [...(g.get(y) || []), f]); }
  return [...g].map(([y, x]) => `<div class="yr"><h3>${y}</h3>${rows(x)}</div>`).join("");
};
const poster = (f, tag) => { const h = HUES[[...f.titre].reduce((a, x) => a + x.charCodeAt(), 0) % 5]; return `<span class="im" style="background:${h[0]};color:${h[1]}">${esc(f.titre)}${cover(f) ? `<img alt="" loading="lazy" src="${esc(f.couverture)}">` : ""}${tag ? `<i>${esc(tag)}</i>` : ""}</span>`; };
const HOUSE = `<svg class="house" viewBox="0 0 720 290" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="sk" x2="0" y2="1"><stop stop-color="#ffd9a0"/><stop offset="1" stop-color="#fff0d2"/></linearGradient><linearGradient id="wa" x2="1"><stop stop-color="#35b7c4"/><stop offset="1" stop-color="#8fe3e0"/></linearGradient></defs><path fill="url(#sk)" d="M0 0h720v290H0z"/><circle cx="596" cy="66" r="34" fill="#ff9d5c"/><path fill="#c3cfa5" d="M0 150C80 96 130 118 200 92s110 40 190 12 120-36 190 4 100 10 140-6v190H0z"/><path fill="#8fae7c" d="M0 186c90-46 150-8 240-34s150 30 250-2 150-10 230-26v170H0z"/><path fill="#4f8560" d="M0 220c120-40 200-14 330-22s230-36 390-14v110H0z"/><path fill="#2d6448" d="M0 246c160-30 330-14 470-20s170-8 250 2v70H0z"/><path fill="#e9d3a9" d="M392 152h176v84H392z"/><path fill="#cfb282" d="M520 152h48v84h-48z"/><path fill="#c4553a" d="M380 154l26-40h148l28 40z"/><path fill="#9c3f2b" d="M520 154l12-40h22l28 40z"/><path fill="#e9d3a9" d="M320 180h72v56h-72z"/><path fill="#c4553a" d="M310 182l16-26h66v26z"/><path fill="#cfb282" d="M430 90h20v28h-20z"/><path fill="#9c3f2b" d="M426 86h28v6h-28z"/><path d="M440 80c-10-14 12-20 2-36s12-18 8-30" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" opacity=".8"/><path fill="#3d6f7a" d="M410 170h16v22h-16zM446 170h16v22h-16zM482 170h16v22h-16zM410 206h16v18h-16zM340 198h14v18h-14z"/><path fill="#6b3a22" d="M450 236v-26a10 10 0 0120 0v26z"/><path fill="#1f5038" d="M604 236c-18-30-12-96 2-122 14 26 20 92 2 122zM640 240c-14-24-10-76 2-98 12 22 16 74 2 98z"/><path fill="#6b3a22" d="M262 200h8v42h-8z"/><circle cx="266" cy="180" r="32" fill="#2d6448"/><circle cx="256" cy="172" r="18" fill="#4f8560"/><path fill="#f3e6c8" d="M330 246h214l30 32H296z"/><path fill="url(#wa)" d="M342 251h190l20 21H318z"/><path fill="#17402f" d="M0 276c200-14 480 8 720-6v20H0z"/></svg>`;

const flatHouse = (x, wall, shade, roof) => `<g transform="translate(${x} 110.4) scale(.6)"><path fill="${wall}" d="M4 92h232v184H4z"/><path fill="${shade}" d="M196 92h40v184h-40z"/><path fill="${roof}" d="M0 92l22-50h196l22 50z"/><path fill="#b5563a" d="M50 20h26v24H50zM160 24h20v20h-20z"/><path fill="${wall}" d="M44 56h26v36H44zM107 56h26v36h-26zM170 56h26v36h-26z"/><path fill="#2f6f8f" d="M49 62h16v30H49zM112 62h16v30h-16zM175 62h16v30h-16z"/><path fill="${shade}" d="M0 90h240v7H0zM4 158h232v5H4zM4 222h232v5H4z"/>${[108, 172].map((y) => [40, 103, 166].map((w) => `<path fill="#2f6f8f" d="M${w} ${y}h32v44h-32z"/><path stroke="#34434f" stroke-width="3" fill="none" d="M${w - 5} ${y + 30}h42v18h-42zM${w + 6} ${y + 30}v18M${w + 16} ${y + 30}v18M${w + 26} ${y + 30}v18"/>`).join("")).join("")}<path fill="#ffd98a" d="M103 172h32v28h-32z"/><path fill="#b5563a" d="M20 236h70v10H20zM150 236h70v10h-70z"/><path fill="#2f6f8f" d="M26 246h58v30H26zM156 246h58v30h-58z"/><path fill="#6b3a22" d="M102 276v-30a18 18 0 0136 0v30z"/></g>`;
const FLATS = `<svg class="house" viewBox="0 0 720 290" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path fill="#ffe9a3" d="M0 0h720v290H0z"/><circle cx="548" cy="62" r="28" fill="#ff7a45"/><path fill="#f6cf62" d="M0 290V204h60v-22h70v36h60v-30h470v-20h60v122z"/>${flatHouse(205, "#f4e6cb", "#dcc79f", "#46586b")}${flatHouse(349, "#f7d9c4", "#e0b69a", "#5b4a5e")}${flatHouse(493, "#f4e6cb", "#dcc79f", "#46586b")}<path fill="#6b3a22" d="M173 226h6v52h-6zM663 226h6v52h-6z"/><circle cx="176" cy="212" r="22" fill="#4f8560"/><circle cx="666" cy="212" r="22" fill="#4f8560"/><path fill="#ffd53d" d="M0 276h720v14H0z"/></svg>`;
const PICS = { maison: HOUSE, immeuble: FLATS };

// ---------- habitudes
const HF = () => conf().habitudes || "🎯 Habitudes.md";
// les jours d'absence sont notés comme un hobby (titre réglé dans la section « habitudes » de _app/page.json), mais n'en sont pas un
const hset = () => conf().sections.find((s) => s.type === "habitudes") || {};
const every = () => parseHabits(S.text(HF()) || "");
// jours où un hobby n'était pas possible : ceux d'absence, pour les hobbies listés dans absence.hobbies (un jour pratiqué reste « fait »)
const awayDays = (name) => { const a = hset().absence; return (a?.hobbies?.includes(name) && every().find((h) => h.name === a.titre)?.days) || {}; };
const awayName = () => (hset().absence?.titre || "").replace(/^./u, (c) => c.toLowerCase());
const habits = () => every().filter((h) => h.name !== hset().absence?.titre);
const auto = () => conf().sections.filter((s) => s.type === "course").flatMap((s) => { const d = json(s.fichier); const days = (l) => Object.fromEntries(l.map((r) => [r.date, 1])); return [["sorties", s.titre], ["renfo", "Renfo"]].filter(([k]) => d?.[k]).map(([k, n]) => ({ name: n, auto: true, days: days(d[k]) })); });
const habitsToday = () => {
  const t = now(), l = [...habits(), ...auto().filter((h) => h.days[t])];
  return l.length ? `<div class="chips"><span>Fait aujourd’hui</span>${l.map((h) => (h.auto ? `<b class="chip y">${esc(h.name)}</b>` : `<button class="chip ${h.days[t] ? "y" : ""}" data-a="day" data-h="${esc(h.name)}" data-d="${t}" aria-pressed="${!!h.days[t]}">${esc(h.name)}${typeof h.days[t] === "number" ? `, ${h.days[t]} min` : ""}</button>`)).join("")}</div>` : "";
};
const setDay = (h, date, val) => S.edit(HF(), { op: "day", heading: `## ${h}`, date, val }, `habitudes: ${h.toLowerCase()} le ${date}`);

// ---------- questions et suggestions de Claude
function asks() {
  const all = F.asks.flatMap((p) => parseAsks(S.text(p) || "").map((a) => ({ ...a, path: p }))), todo = all.filter((a) => !a.answer), sent = all.length - todo.length;
  const wait = sent ? `<p class="mut">${sent} ${sent > 1 ? "réponses envoyées" : "réponse envoyée"}, Claude s’en occupe.</p>` : "";
  if (!todo.length) return wait && `<div class="ask">${wait}</div>`;
  ui.ask = ((ui.ask % todo.length) + todo.length) % todo.length;
  const a = todo[ui.ask], i = ref(a), ch = a.choices.length ? a.choices : a.idea ? ["Non merci"] : [];
  return `<div class="ask"><div class="askh"><b>${a.idea ? "Claude suggère" : "Claude demande"}</b>${todo.length > 1 ? `<span><button data-a="ask" data-n="-1" aria-label="Précédente">‹</button>${ui.ask + 1} sur ${todo.length}<button data-a="ask" data-n="1" aria-label="Suivante">›</button></span>` : ""}</div><p><strong>${inline(a.title)}</strong><br>${inline(a.q)}</p>${ch.length ? `<div class="pick">${ch.map((c) => `<button data-a="answer" data-i="${i}" data-v="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}<form class="add" data-f="answer" data-i="${i}"><input id="fask" name="v" aria-label="Répondre à Claude" placeholder="Répondre avec tes mots" autocomplete="off" enterkeyhint="send"><button>Envoyer</button></form>${wait}</div>`;
}

// ---------- affichage
const stateText = () => ({ load: "Chargement…", ok: "À jour", save: "Enregistrement…", off: S.queue.length ? `Hors ligne, ${S.queue.length} en attente` : "Hors ligne", err: S.error })[S.status];
function render() {
  if (!S.cfg) return login();
  if (!S.loaded) { root.innerHTML = `<div class="load"><h1>Je récupère ta page</h1><progress max="1" value="${S.progress || 0}"></progress><p>${S.status === "err" || S.status === "off" ? `${esc(S.error)}. <button class="lk" data-a="sync">Réessayer</button> <button class="lk" data-a="logout">Changer de token</button>` : "Un peu plus long la première fois."}</p></div>`; return; }
  const act = document.activeElement, keep = Object.fromEntries([...root.querySelectorAll("input[id]")].filter((x) => x.value).map((x) => [x.id, x.value])), fid = act?.id, sel = act?.selectionStart, px = $(".media")?.scrollLeft, sx = $(".links")?.scrollLeft;
  const fk = act?.dataset?.a && root.contains(act) ? [act.dataset.a, act.getAttribute("aria-label") || act.textContent] : null;
  R = [];
  const c = conf(), secs = c.sections, msg = V.messages();
  root.innerHTML = `<nav><div class="links">${secs.map((s) => `<a href="#s-${flat(s.titre)}">${esc(s.titre)}</a>`).join("")}</div><button id="state" class="${S.status}" data-a="settings">${esc(stateText())}</button><form id="cap" data-f="capture"><input id="capi" name="v" aria-label="Capture rapide" placeholder="Noter quelque chose…" autocomplete="off" enterkeyhint="send"><button aria-label="Ajouter">+</button></form></nav>
  <main class="grid"><section id="jour" class="w12">${V.aujourdhui()}</section>${msg ? `<section id="messages" class="w12">${msg}</section>` : ""}${secs.map((s) => { let h; try { h = (V[s.type] || V.page)(s); } catch (e) { console.error(e); h = `<h2>${esc(s.titre)}</h2><p>Cette section n’a pas pu s’afficher.</p>`; } return `<section id="s-${flat(s.titre)}" class="c-${esc(s.couleur)} k-${esc(s.type)} w${+s.largeur || 6}">${h}</section>`; }).join("")}</main>`;
  for (const [id, v] of Object.entries(keep)) { const x = document.getElementById(id); if (x) x.value = v; }
  if (fid && document.getElementById(fid)) { const x = document.getElementById(fid); x.focus({ preventScroll: true }); if (sel != null && x.setSelectionRange) x.setSelectionRange(sel, sel); }
  else if (fk) [...root.querySelectorAll(`[data-a="${fk[0]}"]`)].find((x) => (x.getAttribute("aria-label") || x.textContent) === fk[1])?.focus({ preventScroll: true });
  if (px && $(".media")) $(".media").scrollLeft = px; if (sx) $(".links").scrollLeft = sx;
  roadSize.disconnect(); if ($("#pan")) { drawRoad(); roadSize.observe($("#pan")); }
}
let raf; const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };

function login(err = "") {
  root.innerHTML = `<div class="login"><h1>Bonjour</h1><p>Cette page lit et écrit directement dans ton repo GitHub privé. Rien ne passe par un autre serveur.</p><form data-f="login"><label>Repo privé<input id="lr" name="repo" placeholder="compte/repo" autocapitalize="off" autocorrect="off" spellcheck="false" required></label><label>Token GitHub<input id="lt" name="token" type="password" autocomplete="off" required></label><p id="lerr" class="late" role="alert">${esc(err)}</p><button class="cta">Ouvrir ma page</button></form><p class="mut">Le token reste dans ce navigateur. Crée-le <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">sur GitHub</a>, limité à ce seul repo, avec la permission <b>Contents : Read and write</b> et une date d’expiration.</p></div>`;
}

// ---------- fenêtres
const modal = (h) => { dlg.done = null; dlg.innerHTML = `<form method="dialog">${h}</form>`; dlg.showModal(); };
function editTask(t) {
  modal(`<h2>${isList(t.path) ? "Modifier" : "Modifier la tâche"}</h2><label>Texte<input id="dt" value="${esc(t.text)}" autocomplete="off"></label>${isList(t.path) ? "" : `<label>Échéance<input id="dd" type="date" value="${t.due}"></label>`}${t.rec ? `<p class="mut">Se répète : ${esc(t.rec)}</p>` : ""}${t.notes.length ? `<ul>${t.notes.map((n) => `<li>${inline(n)}</li>`).join("")}</ul>` : ""}<div class="btns"><button value="ok" class="cta">Enregistrer</button><button value="no">Annuler</button><button value="del" class="late">Supprimer</button></div>`);
  dlg.done = () => {
    const text = clean($("#dt").value), due = $("#dd")?.value ?? t.due;
    if (dlg.returnValue === "del") { S.edit(t.path, { op: "remove", raw: t.raw, n: t.n }, `app: retrait de « ${t.text} »`); toast("Supprimé"); }
    else if (dlg.returnValue === "ok" && text && (text !== t.text || due !== t.due)) S.edit(t.path, { op: "replace", raw: t.raw, n: t.n, with: editLine(t.raw, { text, due }) }, `app: modification de « ${text} »`);
  };
}
function editDay(h, d) {
  const v = habits().find((x) => x.name === h)?.days[d];
  modal(`<h2>${esc(h)}</h2><p>${cap(fmt(d, { weekday: "long", day: "numeric", month: "long" }))}</p><button value="ok" hidden></button><div class="pick">${[["1", "Fait"], ["15", "15 min"], ["30", "30 min"], ["45", "45 min"], ["60", "1 h"]].map(([k, l]) => `<button value="${k === "1" ? "y" : k}" aria-pressed="${k === "1" ? v === true : v === +k}">${l}</button>`).join("")}</div><label>Autre durée, en minutes<input id="dm" type="number" inputmode="numeric" min="1" max="999" value="${typeof v === "number" ? v : ""}"></label><div class="btns"><button value="ok" class="cta">Enregistrer</button><button value="no">Annuler</button>${v ? '<button value="0" class="late">Effacer ce jour</button>' : ""}</div>`);
  dlg.done = () => { const r = dlg.returnValue; if (r === "no" || !r) return; const val = r === "y" ? true : r === "ok" ? Math.min(999, Math.round(+$("#dm").value)) || v || true : +r; if (val !== v) setDay(h, d, val); };
}
function editPiece(p) {
  modal(`<h2>Morceau</h2><label>Titre<input id="pt" value="${esc(p.title)}"></label><label>Compositeur<input id="pb" value="${esc(p.by)}"></label><label>Étape<select id="ps">${STAGES.map((s, i) => `<option value="${i}" ${i === p.stage ? "selected" : ""}>${s}</option>`).join("")}</select></label><label>Tonalité<input id="pk" value="${esc(p.key || "")}" placeholder="C major" list="pks"></label><datalist id="pks">${parseScales(S.text(p.path) || "").map((x) => `<option value="${esc(x.name)}">`).join("")}</datalist><div class="btns"><button value="ok" class="cta">Enregistrer</button><button value="no">Annuler</button>${p.raw ? '<button value="del" class="late">Supprimer</button>' : ""}</div>`);
  dlg.done = () => {
    const q = { title: $("#pt").value, by: $("#pb").value, stage: +$("#ps").value, key: $("#pk").value }, line = pieceLine(q);
    if (dlg.returnValue === "del") S.edit(p.path, { op: "remove", raw: p.raw, n: p.n }, `piano: retrait de ${p.title}`);
    else if (dlg.returnValue === "ok" && clean(q.title) && line !== p.raw) S.edit(p.path, p.raw ? { op: "replace", raw: p.raw, n: p.n, with: line } : { op: "add", heading: "## Morceaux", lines: [line] }, `piano: ${clean(q.title)}`);
  };
}
function editScale(p) {
  modal(`<h2>Gamme</h2><label>Nom<input id="gn" value="${esc(p.name)}"></label><label>Progression<input id="gc" value="${esc(p.chords)}" placeholder="C – G7 – F"></label><div class="btns"><button value="ok" class="cta">Enregistrer</button><button value="no">Annuler</button>${p.raw ? '<button value="del" class="late">Supprimer</button>' : ""}</div>`);
  dlg.done = () => {
    const name = $("#gn").value, line = scaleLine({ name, chords: $("#gc").value });
    if (dlg.returnValue === "del") S.edit(p.path, { op: "remove", raw: p.raw, n: p.n }, `piano: retrait de ${p.name}`);
    else if (dlg.returnValue === "ok" && clean(name) && line !== p.raw) S.edit(p.path, p.raw ? { op: "replace", raw: p.raw, n: p.n, with: line } : { op: "add", heading: SCALES, lines: [line] }, `piano: ${clean(name)}`);
  };
}
function showWork(f) {
  const l = (x) => (Array.isArray(x) ? x.join(", ") : x || ""), link = (k, n) => (/^https:/.test(f[k]) ? `<a href="${esc(f[k])}" target="_blank" rel="noopener noreferrer">${n}</a>` : "");
  const rows = [["De", l(f.createurs)], ["Avec", l(f.acteurs)], ["Genre", l(f.genres)], ["IMDb", f.note_imdb?.length ? `${f.note_imdb}/10` : ""], ["Sur mes abonnements", l(f.sur_mes_abos)], ["Streaming", l(f.streaming)], ["Recommandé par", l(f.recommande_par)], ["Ma note", f.ma_note?.length ? `${f.ma_note}/10` : ""]].filter((r) => r[1]);
  const note = (S.text(f.path) || "").split(/^## Mes notes\s*$/m)[1]?.trim();
  modal(`<h2>${esc(f.titre)}</h2><p class="mut">${esc([KIND[f.type] || cap(f.type), l(f.annee), f.statut].filter(Boolean).join(", "))}</p><dl>${rows.map((r) => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join("")}</dl>${note ? markdown(note) : ""}<p class="lks">${link("justwatch", "JustWatch")}${link("allocine", "Allociné")}${link("letterboxd", "Letterboxd")}${link("babelio", "Babelio")}${link("wikipedia", "Wikipédia")}</p><div class="btns"><button value="no" class="cta">Fermer</button></div>`);
  dlg.done = null;
}
let tt; const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 2600); };

// ---------- actions
const A = {
  toggle: (d) => { const t = R[d.i], g = isList(t.path); S.edit(t.path, { op: "toggle", raw: t.raw, n: t.n, stamp: !g, today: now() }, `app: « ${t.text} » ${t.done ? "à refaire" : "fait"}`); },
  edit: (d) => editTask(R[d.i]), piece: (d) => editPiece(R[d.i]), scale: (d) => editScale(R[d.i]), work: (d) => showWork(R[d.i]), pick: (d) => editDay(d.h, d.d),
  day: (d) => { if (habits().find((h) => h.name === d.h)?.days[d.d]) return editDay(d.h, d.d); setDay(d.h, d.d, true); toast("Noté. Touche encore pour préciser la durée."); },
  tab: (d) => { ui.tab[d.k] = +d.i; render(); },
  cu: (d) => { // changer de média ou d'état remet les filtres à zéro
    const c = ui.cu; c[d.k] = d.k === "p" ? +d.v : d.v;
    if (d.k === "m") c.s = c.o = ""; if (d.k === "m" || d.k === "s") c.f = ""; if ("msf".includes(d.k)) { c.p = 0; c.all = ""; }
    render();
  },
  ask: (d) => { ui.ask += +d.n; render(); },
  answer: (d) => reply(R[d.i], d.v),
  clear: (d) => S.edit(d.p, { op: "clear" }, "courses: retrait des articles cochés"),
  sync: () => S.sync(),
  logout: async () => { if (S.queue.length && !confirm("Des modifications ne sont pas encore envoyées. Les perdre ?")) return; await S.logout(); location.reload(); },
  settings: () => { modal(`<h2>Réglages</h2><p>${esc(stateText())}<br><span class="mut">${esc(S.cfg.repo)}</span></p><div class="btns"><button value="sync" class="cta">Actualiser</button><button value="no">Fermer</button><button value="out" class="late">Me déconnecter</button></div><p class="mut">Se déconnecter efface le token et la copie de tes données de ce navigateur.</p>`); dlg.done = () => { if (dlg.returnValue === "sync") S.sync(); if (dlg.returnValue === "out") A.logout(); }; },
};
const reply = (a, text) => { S.edit(a.path, { op: "answer", title: a.title, text }, `réponse: ${a.title}`); toast("Envoyé à Claude"); };
const FORM = {
  capture: (v) => { S.edit(F.inbox, { op: "list", line: v.replace(/^[>#\s]+/, "") || v }, "capture app"); toast("Noté, Claude va le ranger"); },
  task: (v, d) => S.edit(d.p, { op: "add", heading: "## Todo", lines: [`- [ ] ${v}${d.g ? ` ${d.g}` : ""}`] }, `app: ajout de « ${v} »`),
  item: (v, d) => { const old = tasksOf(d.p).find((t) => flat(t.text) === flat(v)); if (old && !old.done) return toast("Déjà dans la liste"); if (old) return S.edit(d.p, { op: "toggle", raw: old.raw, n: old.n, today: now() }, `courses: ${v}`); S.edit(d.p, { op: "list", line: `- [ ] ${cap(v)}`, gap: true }, `courses: ${v}`); },
  wish: (v, d) => S.edit(d.p, { op: "add", heading: `## ${d.s}`, lines: [`- [ ] ${cap(v)}`] }, `achats: ${v}`),
  habit: (v) => { v = cap(v.replace(/^#+\s*/, "")); if (every().some((h) => flat(h.name) === flat(v))) return toast("Déjà suivi"); S.edit(HF(), { op: "add", heading: `## ${v}`, lines: [] }, `habitudes: suivi de ${v.toLowerCase()}`); },
  piece: (v, d) => editPiece({ title: v, by: "", stage: 1, path: d.p }),
  scale: (v, d) => editScale({ name: v, chords: "", path: d.p }),
  answer: (v, d) => reply(R[d.i], v),
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b && !e.target.closest("a")) A[b.dataset.a](b.dataset); });
document.addEventListener("change", (e) => { const k = e.target.dataset?.c; if (k) A.cu({ k, v: e.target.value }); });
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.('[role="button"][data-a]')) { e.preventDefault(); A[e.target.dataset.a](e.target.dataset); } });
document.addEventListener("submit", async (e) => {
  const f = e.target, k = f.dataset.f;
  if (dlg.contains(f)) { const done = dlg.done; dlg.done = null; dlg.returnValue = e.submitter?.value || ""; return done?.(); } // lu tout de suite, sans attendre la fermeture
  if (!k) return;
  e.preventDefault();
  if (k === "login") {
    const b = $(".cta", f), repo = f.repo.value.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$|\.git$/g, "");
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return ($("#lerr").textContent = "Écris le repo sous la forme compte/repo.");
    b.disabled = true;
    try { await S.login(repo, f.token.value.trim()); navigator.storage?.persist?.(); render(); S.sync(); }
    catch (x) { b.disabled = false; $("#lerr").textContent = { 401: "GitHub refuse ce token.", 404: "Repo introuvable. Vérifie son nom et que le token y a accès.", 0: "Pas de connexion à GitHub." }[x.status] || x.message; }
    return;
  }
  const v = clean(f.v.value); if (!v) return;
  f.v.value = ""; FORM[k](v, f.dataset);
});
const info = (e) => { const p = $("#info"); if (!p) return; const b = e.target.closest?.("[data-info]"); p.textContent = b ? b.dataset.info : p.dataset.base; };
for (const n of ["pointerover", "focusin", "click"]) root.addEventListener(n, (e) => { if (e.target.closest?.("#pan")) info(e); });
root.addEventListener("pointerout", (e) => { if (e.target.closest?.("#pan") && e.pointerType === "mouse") info({ target: root }); });
root.addEventListener("error", (e) => { if (e.target.tagName === "IMG") e.target.remove(); }, true); // affiche absente : le titre reste visible

S.addEventListener("change", later);
S.addEventListener("progress", () => (S.loaded ? later() : (() => { const p = $("progress"); if (p) p.value = S.progress; })()));
S.addEventListener("lost", () => toast("Un élément avait déjà changé ailleurs, rien n’a été écrasé."));
addEventListener("storage", (e) => { if (e.key === "page.cfg" && !e.newValue) location.reload(); });
addEventListener("online", () => S.cfg && S.sync());
let day = now();
document.addEventListener("visibilitychange", () => { if (!S.cfg) return; if (day !== now()) { day = now(); render(); } S.sync(); });
setInterval(() => { if (S.cfg && !document.hidden) { if (day !== now()) { day = now(); render(); } S.sync(); } }, 60000);
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
if (S.cfg) await S.restore();
render();
if (S.cfg) S.sync();
