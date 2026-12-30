import test from "node:test"; import assert from "node:assert/strict";
import { applyOp, parseTasks, nextDate, editLine, parseHabits, streak, weekGoal, ranges, parsePieces, pieceLine, parseScales, scaleLine, parseAsks, parseRace, frontmatter, addDays, monday } from "../core.js";
const today = "2026-12-23", eq = assert.equal;
const tog = (text, raw, stamp = true) => applyOp(text, { op: "toggle", raw, n: 0, today, stamp });

test("cocher puis décocher rend le fichier identique", () => {
  const a = "## Todo\n\n- [ ] Laver #maison\n\t- détail\n", b = tog(a, "- [ ] Laver #maison");
  eq(b, "## Todo\n\n- [x] Laver #maison ✅ 2026-12-23\n\t- détail\n");
  eq(tog(b, "- [x] Laver #maison ✅ 2026-12-23"), a);
});
test("les courses n'ont pas de date", () => eq(tog("- [ ] 🧈 Beurre\n", "- [ ] 🧈 Beurre", false), "- [x] 🧈 Beurre\n"));
test("récurrence", () => {
  eq(tog("- [ ] Revue 📅 2027-01-15 🔁 every 3 months #finances\n", "- [ ] Revue 📅 2027-01-15 🔁 every 3 months #finances"),
    "- [ ] Revue 📅 2027-04-15 🔁 every 3 months #finances\n- [x] Revue 📅 2027-01-15 🔁 every 3 months #finances ✅ 2026-12-23\n");
  eq(nextDate("every month", "2026-01-31", today), "2026-02-28");
  eq(nextDate("every year", "2028-02-29", today), "2029-02-28");
  eq(nextDate("every monday", "2026-12-21", today), "2026-12-28");
  eq(nextDate("every 2 weeks when done", "2026-01-01", today), "2027-01-06");
  eq(nextDate("every blue moon", "2026-01-01", today), "");
});
test("lecture d'une tâche", () => {
  const [t] = parseTasks("## Todo\n### 📞 Appels\n- [ ] Appeler Paul 📅 2026-12-31 ⏫ #maison\n\t- Noté hier\n");
  eq(t.text, "Appeler Paul"); eq(t.due, "2026-12-31"); eq(t.high, true); eq(t.h3, "📞 Appels");
  assert.deepEqual(t.tags, ["#maison"]); assert.deepEqual(t.notes, ["Noté hier"]);
  eq(parseTasks("- [ ] …").length, 0);
  eq(parseTasks("- [ ] Cadre 50×50 #12a").length, 1);
});
test("sous-tâches", () => { const t = parseTasks("- [ ] Noël\n\t- [ ] BD\n"); eq(t[1].parent, t[0]); });
test("modifier garde les marqueurs", () => {
  eq(editLine("- [ ] A 📅 2026-01-01 🔁 every year #x", { text: "B", due: "2027-01-01" }), "- [ ] B 📅 2027-01-01 🔁 every year #x");
  eq(editLine("\t- [ ] A 📅 2026-01-01", { text: "A", due: "" }), "\t- [ ] A");
});
test("ajouter dans une section", () => {
  const add = (t, h) => applyOp(t, { op: "add", heading: h, lines: ["- [ ] N"] });
  eq(add("## Todo\n\n- [ ] A\n\n## Infos\n\nx\n", "## Todo"), "## Todo\n\n- [ ] A\n- [ ] N\n\n## Infos\n\nx\n");
  eq(add("## Todo\n\n## Infos\n", "## Todo"), "## Todo\n\n- [ ] N\n\n## Infos\n");
  eq(add("x\n", "## Todo"), "x\n\n## Todo\n\n- [ ] N\n");
  eq(add("", "## Todo"), "## Todo\n\n- [ ] N\n");
  eq(add("## Todo\n\nintro\n\n### A\n\n- [ ] a\n", "## Todo"), "## Todo\n\nintro\n- [ ] N\n\n### A\n\n- [ ] a\n");
});
test("supprimer emporte les détails", () => eq(applyOp("- [ ] A\n\t- d\n- [ ] B\n", { op: "remove", raw: "- [ ] A", n: 0 }), "- [ ] B\n"));
test("élément disparu", () => eq(applyOp("- [ ] B\n", { op: "remove", raw: "- [ ] A", n: 0 }), null));
test("doublons : la ligne la plus proche", () => eq(applyOp("- [ ] A\nx\n- [ ] A\n", { op: "toggle", raw: "- [ ] A", n: 2, today }), "- [ ] A\nx\n- [x] A\n"));
test("inbox et courses", () => {
  eq(applyOp("> En-tête\n", { op: "list", line: "plombier" }), "> En-tête\nplombier\n");
  eq(applyOp("> T\n\n- [x] A\n- [ ] B\n", { op: "clear" }), "> T\n\n- [ ] B\n");
});
test("réponse à Claude", () => {
  const t = "> x\n\n### Sel\n*Capture du 2026-12-07*\n❓ Quoi ?\n💬\n\n### B\n💡 Idée\n💬\n";
  const r = applyOp(t, { op: "answer", title: "Sel", text: "une\ncourse" });
  assert.match(r, /❓ Quoi \?\n💬 une course\n\n### B\n💡 Idée\n💬\n/);
  eq(parseAsks(r)[0].answer, "une course"); eq(parseAsks(r)[1].idea, true);
});
test("habitudes", () => {
  const d = (t, date, val, heading = "## Piano") => applyOp(t, { op: "day", heading, date, val });
  let t = d("> Intro\n", "2026-12-22", 30); eq(t, "> Intro\n\n## Piano\n\n- 2026-12-22 : 30 min\n");
  t = d(t, "2026-12-23", true); eq(t, "> Intro\n\n## Piano\n\n- 2026-12-23\n- 2026-12-22 : 30 min\n");
  t = d(t, "2026-12-20", 5); t = d(t, "2026-12-21", 5); t = d(t, "2026-12-22", 45);
  t = d(t, "2026-12-23", 10, "## Dessin");
  const h = parseHabits(t); eq(Object.keys(h[0].days).join(), "2026-12-23,2026-12-22,2026-12-21,2026-12-20");
  eq(h[0].days["2026-12-22"], 45); eq(h[1].days[today], 10); eq(streak(h[0].days, today), 4);
  t = d(t, "2026-12-23", 0); eq(streak(parseHabits(t)[0].days, today), 3);
  eq(d("## Piano\n\n## B\n", today, true), "## Piano\n\n- 2026-12-23\n\n## B\n");
});
test("objectif de la semaine et absences", () => {
  const H = "## Absent", t = applyOp("## Piano\n", { op: "days", heading: H, from: "2026-12-31", to: "2027-01-03", val: true });
  eq(t, "## Piano\n\n## Absent\n\n- 2027-01-03\n- 2027-01-02\n- 2027-01-01\n- 2026-12-31\n");
  const a = parseHabits(t)[1].days;
  assert.deepEqual(ranges(a), [{ from: "2026-12-31", to: "2027-01-03" }]);
  eq(weekGoal(6, a, "2026-12-28"), 3); eq(weekGoal(6, a, "2027-01-04"), 6); eq(weekGoal(6, {}, "2026-12-28"), 6);
  eq(weekGoal(6, Object.fromEntries(Array.from({ length: 7 }, (_, i) => [addDays("2027-01-04", i), true])), "2027-01-04"), 0);
  const u = applyOp(t, { op: "days", heading: H, from: "2027-01-01", to: "2027-01-02", val: 0 });
  eq(ranges(parseHabits(u)[1].days).length, 2);
});
test("morceaux", () => { const l = "- Clair de lune — Debussy · Au tempo", [p] = parsePieces("## Morceaux\n\n" + l + "\n"); eq(p.stage, 3); eq(pieceLine(p), l); const k = "- Für Elise · Su par cœur · A minor", [q] = parsePieces("## Morceaux\n\n" + k + "\n"); eq(q.stage, 4); eq(q.key, "A minor"); eq(pieceLine(q), k); });
test("gammes", () => { const t = "- C major : C – G7 – F", [a, b] = parseScales("## Gammes et progressions\n\n" + t + "\n- D minor\n"); eq(a.chords, "C – G7 – F"); eq(scaleLine(a), t); eq(b.name, "D minor"); eq(scaleLine(b), "- D minor"); });
test("fiche", () => { const f = frontmatter('---\ntitre: "L\\"été"\nnote: 7\ncreateurs:\n  - "[[A B]]"\n---\n'); eq(f.titre, 'L"été'); eq(f.createurs[0], "A B"); });
test("course préparée", () => {
  const r = parseRace("- **Objectif** : finir (50 km)\n- **Échéance** : 2027-05-01\n\n## Astuces\n\n- Boire souvent\n- Marcher\n\n## Journal\n\n- 2026-12-23 : début\n");
  eq(r.km, "50"); eq(r.date, "2027-05-01"); assert.deepEqual(r.tips, ["Boire souvent", "Marcher"]);
  assert.deepEqual(parseRace(""), { date: "", km: "", tips: [] });
});
test("dates", () => { eq(addDays("2026-12-31", 1), "2027-01-01"); eq(monday("2026-12-27"), "2026-12-21"); });
