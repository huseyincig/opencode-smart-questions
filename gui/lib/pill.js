const ui = require("@opencode/ui");
const view = require("./view");

/** @type {Record<string, { tone?: Tone, icon: IconName }>} */
const LOOK = {
  evaluating: { icon: "clock" },
  countdown: { tone: "accent", icon: "clock" },
  submitting: { tone: "accent", icon: "arrow-up" },
  manual: { tone: "warning", icon: "warning" },
  unclassified: { tone: "accent", icon: "help" },
  cancelled: { icon: "circle-ban-sign" },
  error: { tone: "danger", icon: "circle-x" },
};

/**
 * @param {any} app
 * @returns {ComposerPillSpec}
 */
function composerPill(app) {
  const { store, t } = app;
  return {
    id: "status",
    show(props) {
      const scope = store.observe(props.sessionId, props.directory);
      const state = scope.state;
      const look = state && LOOK[state.phase];
      if (!look) return null;
      const seconds = store.remaining(scope);
      let label = t(`pill.${state.phase}`);
      if (state.phase === "countdown") {
        label = seconds === null ? t("pill.pending") : t("pill.countdown", { time: view.clockText(seconds) });
      }
      if (!store.connected()) return { label, icon: "warning", tone: "warning", title: `${label}. ${t("panel.offline")}` };
      return { label, ...look };
    },
    renderMenu(_, props) {
      const scope = store.observe(props.sessionId, props.directory);
      const state = scope.state;
      if (!state) return ui.col({ pad: 8 }, [ui.text(t("panel.empty"), { color: "text-weak" })]);
      const lines = view.choiceLines(state);
      return ui.col({ pad: 8, gap: 8 }, [
        state.title ? ui.text(state.title, { weight: "medium", color: "text-strong", wrap: true }) : null,
        ui.text(t(lines.length ? "panel.choices" : "panel.noChoice"), { size: 12, color: "text-weak" }),
        ...lines.map((/** @type {string} */ line) => ui.text(line, { wrap: true })),
        state.phase === "countdown" ? ui.text(t("hint.countdown"), { size: 12, color: "text-weak", wrap: true }) : null,
        view.actions(app, scope, false, app.toast),
        ui.button({ key: "details", text: t("action.details"), variant: "ghost", onPress: () => app.openPanel() }),
      ]);
    },
  };
}

module.exports = { composerPill };
