// Favorites: LIKE and DISLIKE for the melodies in the Crowd Melody devices
// (his ask 2026-12-10: "a way to save what's playing ... a bank of favorites
// ... maybe even a dislike button, and then you can remember those so that we,
// over time, really just play the good stuff"; the buttons sit on the Crowd
// Control TouchOSC page and keep all three parts together).
//
// A melody = what the bass, lead and cine devices hold at that moment: their
// three grids and note lengths, the 4 chord roots, and what wrote them (tags
// such as "lead:call", "bass:offbeat", "cine:pad", "chords:<Scaler line>").
//
//   LIKE     saves the melody in the bank (once), and each of its tags scores +1
//   DISLIKE  bans the melody (it is never written again), each tag scores -1,
//            and a liked melody that gets a DISLIKE leaves the bank
//   FAVORITE plays the next melody from the bank
// A new melody whose tags score below zero is thrown away and written again
// more often the lower the score (never always: new ideas still come), and a
// banned one always. Scores stay between -4 and +4.
// Saved in sets/melody-favorites.json by the bridge (store.save).

export const SCORE_LIMIT = 4;
export const NEW_SHARE = 0.6; // his example 2026-12-10: 60 % new, 40 % liked
const PARTS = ['lead', 'bass', 'cine'];

// One string for a melody's three grids: the same notes, the same melody.
export const melodyHash = (parts) => PARTS.map((p) => (parts[p]?.masks ?? []).join('.')).join('|');
export const leadHash = (parts) => (parts.lead?.masks ?? []).join('.');

export class Favorites {
  constructor({ store = null } = {}) {
    this.liked = []; // [{ id, hash, at, genre, roots, parts: { lead|bass|cine: { masks, gate, name } }, tags, written }]
    this.banned = []; // the whole melody, like a liked one: never played, filed for rework (his call 2026-12-10)
    this.newShare = NEW_SHARE; // of the new melodies, the share that is newly written (the rest: liked ones)
    this.scores = {}; // tag -> -4..4
    this.store = store;
    this.cursor = -1; // the bank's melody FAVORITE played last
    this.nextId = 1;
  }

  load(data) {
    if (!data) return this;
    this.liked = data.liked ?? [];
    this.banned = data.banned ?? [];
    this.scores = data.scores ?? {};
    this.newShare = Number.isFinite(data.newShare) ? data.newShare : NEW_SHARE;
    this.nextId = 1 + Math.max(0, ...this.liked.map((m) => m.id ?? 0));
    return this;
  }

  data() {
    return {
      about: 'Crowd Melody favorites: LIKE saves bass + lead + cine together; DISLIKE files them whole in banned (never played, kept for rework); scores = how much each style is liked (-4..4); newShare = the share of new melodies that are newly written (the rest come from liked)',
      newShare: this.newShare,
      liked: this.liked,
      banned: this.banned,
      scores: this.scores,
    };
  }

  save() {
    this.store?.save(this.data());
  }

  score(tags = []) {
    return tags.reduce((s, t) => s + (this.scores[t] ?? 0), 0);
  }

  nudge(tags, by) {
    for (const t of tags) this.scores[t] = Math.max(-SCORE_LIMIT, Math.min(SCORE_LIMIT, (this.scores[t] ?? 0) + by));
  }

  isLiked(hash) {
    return this.liked.find((m) => m.hash === hash) ?? null;
  }

  isBanned(snap) {
    return this.banned.some((b) => b.hash === snap.hash || (b.lead && b.lead === leadHash(snap.parts)));
  }

  // LIKE: { added, fav } (added = false when it was already in the bank).
  like(snap, extra = {}) {
    if (!snap) return { added: false, fav: null };
    const had = this.isLiked(snap.hash);
    if (had) return { added: false, fav: had };
    const fav = { id: this.nextId++, at: new Date().toISOString(), ...extra, ...snap };
    this.liked.push(fav);
    this.banned = this.banned.filter((b) => b.hash !== snap.hash);
    this.nudge(snap.tags ?? [], +1);
    this.save();
    return { added: true, fav };
  }

  // DISLIKE: { removed } (the bank's melody it took out, if it was one).
  dislike(snap) {
    if (!snap) return { removed: null };
    const removed = this.isLiked(snap.hash);
    if (removed) this.liked = this.liked.filter((m) => m !== removed);
    // filed whole (the melody, its chords and tags), never deleted: to rework later
    if (!this.banned.some((b) => b.hash === snap.hash)) this.banned.push({ ...(removed ?? {}), ...snap, lead: leadHash(snap.parts), at: new Date().toISOString(), tags: snap.tags ?? [] });
    this.nudge(snap.tags ?? [], -1);
    this.save();
    return { removed };
  }

  // May a newly written melody play? Banned: no. Liked styles: yes. Disliked
  // styles: thrown away with a chance that grows with how disliked they are.
  accept(snap, rng = Math.random) {
    if (this.isBanned(snap)) return false;
    const s = this.score(snap.tags);
    if (s >= 0) return true;
    return rng() >= Math.min(0.85, -s * 0.25);
  }

  // When a new melody is due: a liked one to play instead (the bank's next,
  // not the one that plays now), or null = write a new one. newShare of the
  // time it is new; with nothing liked it is always new.
  pick(rng = Math.random, except = null) {
    if (!this.liked.length || rng() < this.newShare) return null;
    for (let k = 1; k <= this.liked.length; k++) {
      const i = (this.cursor + k + this.liked.length) % this.liked.length;
      if (this.liked[i].hash !== except) {
        this.cursor = i;
        return this.liked[i];
      }
    }
    return null;
  }

  // The share of new melodies that are newly written, 0-1 in 10 % steps.
  setNewShare(v) {
    this.newShare = Math.max(0, Math.min(1, Math.round(v * 10) / 10));
    this.save();
    return this.newShare;
  }

  // The next melody of the bank (round and round), or null.
  next() {
    if (!this.liked.length) return null;
    this.cursor = (this.cursor + 1) % this.liked.length;
    return this.liked[this.cursor];
  }
}
