/** Which first-run lesson is on screen, or null when the tutor stays quiet. */
export function tutorLesson(settings, mode) {
  if (!settings || settings.tutorSkipped) return null;
  if (mode === "exploring" && !settings.tutorSeenMove) return "move";
  if (mode === "playing" && !settings.tutorSeenDuel) return "duel";
  return null;
}

/**
 * After a skip, the first duel keeps a sheet for pass movement, the turn,
 * and the rival's next move. It is not a lesson and it does not take a turn.
 */
export function duelReferenceAvailable(session) {
  const settings = session?.profile?.settings;
  const duel = session?.g?.duel;
  return !!(
    settings?.tutorSkipped &&
    session.mode === "playing" &&
    duel?.firstDuel &&
    !duel.result?.pending
  );
}

function paint(node, hidden) {
  if (node) node.hidden = hidden;
}

/** Pass movement, then the four shipped duel actions. Skip hides both lessons. */
export class FirstRunTutor {
  constructor(session, document) {
    this.session = session;
    this.document = document;
    this.$ = (id) => document.getElementById(id);
    this.openedPad = false;
    this.referenceOpen = false;
    const mark = (key) => () => session.setSetting(key, true);
    this.$("tutor-move-done").onclick = mark("tutorSeenMove");
    this.$("tutor-skip-move").onclick = mark("tutorSkipped");
    this.$("tutor-duel-done").onclick = mark("tutorSeenDuel");
    this.$("tutor-skip-duel").onclick = mark("tutorSkipped");
    const open = this.$("duel-reference-open");
    const close = this.$("duel-reference-close");
    if (open) open.onclick = () => {
      if (!duelReferenceAvailable(this.session)) return;
      this.referenceOpen = true;
      this.sync();
    };
    if (close) close.onclick = () => {
      this.referenceOpen = false;
      this.sync();
    };
    this.off = [
      session.bus.on("state:changed", () => this.sync()),
      session.bus.on("settings:changed", () => this.sync()),
      session.bus.on("duel:result", () => this.sync()),
      session.bus.on("first-win-guide:changed", () => this.sync()),
    ];
    this.sync();
  }
  sync() {
    if (this.session.g?.duel?.result?.pending) {
      this.referenceOpen = false;
      this.$("tutor-duel").hidden = true;
      this.$("tutor-move").hidden = true;
      paint(this.$("duel-reference"), true);
      paint(this.$("duel-reference-open"), true);
      return;
    }
    const lesson = tutorLesson(this.session.profile.settings, this.session.mode);
    const showingFirstWinNext = this.session.mode === "exploring" && !!this.session.g?.firstWinGuide;
    this.$("tutor-move").hidden = lesson !== "move" || showingFirstWinNext;
    this.$("tutor-duel").hidden = lesson !== "duel";
    const available = duelReferenceAvailable(this.session);
    if (!available) this.referenceOpen = false;
    paint(this.$("duel-reference"), !(available && this.referenceOpen));
    paint(this.$("duel-reference-open"), !(available && !this.referenceOpen));
    if (lesson === "move" && !this.openedPad) {
      const menu = this.$("roam-menu");
      if (menu) menu.open = true;
      this.openedPad = true;
    }
  }
  dispose() {
    this.off.forEach((off) => off());
  }
}
