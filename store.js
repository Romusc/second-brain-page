// Synchronisation : lit le repo privé par l'API GitHub, garde une copie locale, envoie les modifications.
import { applyOp } from "./core.js";

const API = "https://api.github.com";
const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)), del: (k) => localStorage.removeItem(k) };
const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
const b64 = (s) => { const b = new TextEncoder().encode(s); let r = ""; for (let i = 0; i < b.length; i += 8192) r += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(r); };
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

// ---- copie locale (IndexedDB) ; l'app marche sans, en plus lent
const open = () => new Promise((ok, ko) => { const r = indexedDB.open("page", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const idb = async (mode, f) => { try { const db = await open(); return await new Promise((ok, ko) => { const t = db.transaction("kv", mode), q = f(t.objectStore("kv")); t.oncomplete = () => { db.close(); ok(q?.result); }; t.onerror = () => { db.close(); ko(t.error); }; }); } catch { return undefined; } };

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export class Store extends EventTarget {
  base = new Map(); paths = []; loaded = false; status = "load"; error = "";
  #cache = new Map(); #timer = 0; #old = new Map(); #wrote = 0; #writes = 0; #busy = null;
  cfg = ls.get("page.cfg", null);

  get queue() { return ls.get("page.queue", []); }
  #emit() { this.dispatchEvent(new Event("change")); }
  #set(status, error = "") { this.status = status; this.error = error; this.#emit(); }

  async #api(path, opt = {}) {
    let r;
    try {
      r = await fetch(API + path, { cache: "no-cache", ...opt, headers: { Authorization: `Bearer ${this.cfg.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...opt.headers } });
    } catch { throw new HttpError(0, "Hors ligne"); }
    if (!r.ok) throw new HttpError(r.status, (await r.json().catch(() => ({}))).message || `Erreur ${r.status}`);
    return r;
  }

  async login(repo, token) {
    this.cfg = { repo, token, branch: "main" };
    try { this.cfg.branch = (await (await this.#api(`/repos/${repo}`)).json()).default_branch; }
    catch (e) { this.cfg = null; throw e; }
    ls.set("page.cfg", this.cfg);
  }
  async logout() {
    clearTimeout(this.#timer);
    for (const k of ["page.cfg", "page.queue", "page.try"]) ls.del(k);
    await idb("readwrite", (s) => s.clear());
  }

  /** Affiche tout de suite la dernière copie connue. */
  async restore() {
    const c = await idb("readonly", (s) => s.get("files"));
    if (c?.repo !== this.cfg.repo) return false;
    this.base = new Map(c.files); this.paths = c.paths; this.loaded = true; this.#cache.clear(); this.#emit();
    return true;
  }
  #save() { return idb("readwrite", (s) => s.put({ repo: this.cfg.repo, files: [...this.base], paths: this.paths }, "files")); }

  /** Texte affiché = dernière version connue + modifications en attente. */
  text(path) {
    if (this.#cache.has(path)) return this.#cache.get(path);
    let t = this.base.get(path)?.text ?? null;
    for (const o of this.queue) if (o.path === path) t = applyOp(t ?? "", o) ?? t;
    this.#cache.set(path, t);
    return t;
  }
  files(test) { return [...new Set([...this.base.keys(), ...this.queue.map((o) => o.path)])].filter(test); }

  edit(path, op, message) {
    ls.set("page.queue", [...this.queue, { ...op, path, message, id: `${Date.now()}-${Math.random()}` }]);
    this.#cache.delete(path);
    this.#set("save");
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.sync(), 1200);
  }

  /** Envoie ce qui attend, puis récupère les nouveautés. Un seul passage à la fois, même avec plusieurs onglets. */
  sync() {
    return (this.#busy ??= (async () => {
      const run = async () => {
        if (!this.cfg) return;
        try { await this.#flush(); await this.#pull(); this.#set(this.queue.length ? "save" : "ok"); }
        catch (e) {
          if (!(e instanceof HttpError)) console.error(e);
          const msg = { 0: "Hors ligne", 401: "Token refusé ou expiré", 403: /rate limit/i.test(e.message) ? "Limite GitHub atteinte, réessai plus tard" : "Le token n'a pas le droit d'écrire", 404: "Repo introuvable avec ce token" };
          this.#set(e.status === 0 ? "off" : "err", msg[e.status] || e.message);
        }
      };
      try { await (navigator.locks ? navigator.locks.request("page-sync", run) : run()); }
      finally { this.#busy = null; }
      if (this.status === "save" && this.cfg) { clearTimeout(this.#timer); this.#timer = setTimeout(() => this.sync(), 1200); }
    })());
  }

  async #read(path) {
    try {
      const j = await (await this.#api(`/repos/${this.cfg.repo}/contents/${enc(path)}?ref=${encodeURIComponent(this.cfg.branch)}`)).json();
      this.base.set(path, { sha: j.sha, text: unb64(j.content) });
    } catch (e) { if (e.status !== 404) throw e; this.base.delete(path); }
    this.#cache.delete(path);
  }

  async #flush() {
    let tries = 0;
    // Un envoi a pu aboutir sans que la réponse nous parvienne : on vérifie avant de renvoyer.
    const last = ls.get("page.try", null);
    if (last) {
      await this.#read(last.path);
      if (this.base.get(last.path)?.text === last.text) this.#drop(last.ids);
      ls.del("page.try");
    }
    for (let q; (q = this.queue).length; ) {
      const path = q[0].path, ops = q.filter((o) => o.path === path), ids = ops.map((o) => o.id), cur = this.base.get(path);
      let text = cur?.text ?? "", lost = 0;
      for (const o of ops) { const t = applyOp(text, o); t === null ? lost++ : (text = t); }
      if (text !== (cur?.text ?? "")) {
        const names = [...new Set(ops.map((o) => o.message))];
        const message = names.length === 1 ? names[0] : `app: ${ops.length} modifications (${path.split("/").pop().replace(/\.\w+$/, "")})`;
        ls.set("page.try", { path, text, ids });
        try {
          const r = await (await this.#api(`/repos/${this.cfg.repo}/contents/${enc(path)}`, { method: "PUT", body: JSON.stringify({ message, content: b64(text), branch: this.cfg.branch, ...(cur && { sha: cur.sha }) }) })).json();
          if (cur) this.#old.set(cur.sha, Date.now());
          this.base.set(path, { sha: r.content.sha, text });
          if (!this.paths.includes(path)) this.paths.push(path);
          this.#wrote = Date.now(); this.#writes++;
        } catch (e) {
          if (e.status) ls.del("page.try");
          if ((e.status === 409 || e.status === 422) && tries++ < 5) { await new Promise((r) => setTimeout(r, 300 * tries)); await this.#read(path); continue; }
          throw e;
        }
        ls.del("page.try");
      }
      tries = 0;
      this.#drop(ids);
      if (lost) this.dispatchEvent(new CustomEvent("lost", { detail: lost }));
      await this.#save();
      this.#emit();
    }
  }
  #drop(ids) { ls.set("page.queue", this.queue.filter((o) => !ids.includes(o.id))); this.#cache.clear(); }

  async #pull() {
    if (Date.now() - this.#wrote < 5000) return; // la liste GitHub peut retarder de quelques secondes après un envoi
    const { tree } = await (await this.#api(`/repos/${this.cfg.repo}/git/trees/${encodeURIComponent(this.cfg.branch)}?recursive=1`)).json();
    const keep = tree.filter((f) => f.type === "blob" && f.size < 1e6 && (/^_app\/[^/]+\.json$/.test(f.path) || (f.path.endsWith(".md") && !/^(CLAUDE\.md|📖|_|\.|inbox\/)/u.test(f.path))));
    const known = new Map([...this.base.values()].map((f) => [f.sha, f.text]));
    const stale = (sha) => Date.now() - (this.#old.get(sha) || 0) < 60000;
    const depth = (f) => (f.path.startsWith("_app/") ? 0 : f.path.split("/").length);
    const todo = keep.filter((f) => this.base.get(f.path)?.sha !== f.sha && !stale(f.sha)).sort((a, b) => depth(a) - depth(b));
    this.paths = tree.filter((f) => f.type === "blob").map((f) => f.path);
    const names = new Set(keep.map((f) => f.path));
    for (const p of this.base.keys()) if (!names.has(p)) this.base.delete(p);
    let i = 0, n = 0;
    const early = todo.filter((f) => depth(f) < 3).length;
    const work = async () => {
      while (i < todo.length) {
        const f = todo[i++];
        const text = known.get(f.sha) ?? (await (await this.#api(`/repos/${this.cfg.repo}/git/blobs/${f.sha}`, { cache: "default", headers: { Accept: "application/vnd.github.raw+json" } })).text());
        this.base.set(f.path, { sha: f.sha, text }); this.#cache.delete(f.path);
        this.progress = ++n / todo.length;
        if (!this.loaded && n >= early) { this.loaded = true; this.#emit(); }
        else if (!this.loaded || n % 40 === 0) this.dispatchEvent(new Event("progress"));
      }
    };
    await Promise.all(Array.from({ length: 8 }, work));
    this.progress = 1; this.loaded = true; this.#cache.clear();
    if (todo.length || names.size !== known.size) await this.#save();
  }
}
