const ui = require("@opencode/ui");
const view = require("./view");
const { CONFIG_FIELDS } = require("./store");

const NARROW = 360;

/** @type {Record<string, "neutral" | "accent" | "warning" | "danger" | "success">} */
const BADGE = {
  evaluating: "neutral",
  countdown: "accent",
  submitting: "accent",
  manual: "warning",
  unclassified: "accent",
  cancelled: "neutral",
  replied: "success",
  error: "danger",
};

/** @param {string} key @param {string} text @param {SemanticToken} fill @param {Role} role */
function banner(key, text, fill, role) {
  return ui.col({ key, pad: 8, radius: 6, fill, role }, [ui.text(text, { wrap: true, color: "text-strong" })]);
}

/** @param {string} text */
const weak = (text) => ui.text(text, { size: 12, color: "text-weak", wrap: true });

/** @param {string} text */
const heading = (text) => ui.text(text, { weight: "semibold", color: "text-strong", role: "heading" });

/** @param {any} app @param {any} scope @param {number} width */
function question(app, scope, width) {
  const { store, t } = app;
  const state = scope.state;
  if (!state) {
    if (scope.status === "unavailable") return [];
    if (scope.status === "loading") {
      return [ui.row({ gap: 8, align: "center" }, [ui.loader({}), ui.text(t("panel.loading"))])];
    }
    return [ui.text(t("panel.empty"), { color: "text-weak" })];
  }
  const seconds = store.remaining(scope);
  const lines = view.choiceLines(state);
  return [
    ui.row({ role: "status" }, [ui.badge({ key: "phase", text: t(`phase.${state.phase}`), variant: BADGE[state.phase] })]),
    state.title ? ui.text(state.title, { size: 15, weight: "semibold", color: "text-strong", wrap: true }) : null,
    state.agentName ? weak(t("panel.agent", { name: state.agentName })) : null,
    state.phase === "countdown" && seconds !== null
      ? ui.col({ gap: 6 }, [
          ui.text(t("pill.countdown", { time: view.clockText(seconds) }), { tabular: true, role: "timer" }),
          state.timeoutMs > 0
            ? ui.progressBar({
                value: Math.min(seconds, state.timeoutMs / 1000),
                max: state.timeoutMs / 1000,
                tone: "accent",
                label: t("phase.countdown"),
              })
            : null,
        ])
      : null,
    weak(t(lines.length ? "panel.choices" : "panel.noChoice")),
    ...lines.map((/** @type {string} */ line) =>
      ui.col({ pad: 8, radius: 6, fill: "surface-1", border: "border-weak" }, [ui.text(line, { wrap: true, selectable: true })]),
    ),
    state.reasonCode ? weak(t("panel.reason", { code: state.reasonCode })) : null,
    state.errorCode ? weak(t("panel.error", { code: state.errorCode })) : null,
    state.cancelReason ? weak(t("panel.cancelReason", { reason: state.cancelReason })) : null,
    state.phase === "countdown" ? weak(t("hint.countdown")) : null,
    view.actions(app, scope, width < NARROW, (outcome) => {
      // Without a banner the outcome belongs to a form that is gone, so say it in a toast.
      if (scope.notice === null) app.toast(outcome);
    }),
  ];
}

/** @param {any} app @param {any} scope */
function history(app, scope) {
  const { t } = app;
  if (!scope.history.length) return [weak(t("panel.noHistory"))];
  return scope.history.map((/** @type {any} */ item) =>
    weak([app.time(item.timestamp), item.status, item.reasonCode].filter(Boolean).join(" · ")),
  );
}

/** @param {any} app @param {any} config */
function settings(app, config) {
  const { t } = app;
  if (!config) return [weak(t("panel.noConfig"))];
  return CONFIG_FIELDS.map((field) => {
    let value = config[field];
    if (typeof value === "boolean") value = t(value ? "value.yes" : "value.no");
    else if (field === "timeoutMs") value = t("value.seconds", { count: value / 1000 });
    return weak(`${t(`config.${field}`)}: ${value}`);
  });
}

/**
 * @param {any} app
 * @returns {PanelSpec}
 */
function detailsPanel(app) {
  const { store, t } = app;
  return {
    id: "details",
    title: t("panel.title"),
    description: t("panel.description"),
    icon: "clock",
    mobile: { title: t("panel.title"), order: 50, kind: "drawer", icon: "clock" },
    render(_, props) {
      const scope = store.observe(props.sessionId, props.directory, true);
      return ui.col({ w: "full", h: "full", scrollY: true, pad: props.width < NARROW ? 8 : 12, gap: 8 }, [
        store.connected() ? null : banner("offline", t("panel.offline"), "status-warning-bg", "alert"),
        scope.status === "unavailable"
          ? ui.col({ gap: 8 }, [
              banner("unavailable", t("outcome.unavailable"), "status-danger-bg", "alert"),
              ui.row({}, [ui.button({ key: "retry", text: t("action.retry"), onPress: () => store.retry(scope) })]),
            ])
          : null,
        scope.owner === "tui" ? banner("owner", t("panel.tuiOwner"), "status-info-bg", "status") : null,
        scope.notice ? banner("notice", t(`outcome.${scope.notice}`), "status-info-bg", "status") : null,
        ...question(app, scope, props.width),
        ui.divider({}),
        heading(t("panel.history")),
        ...history(app, scope),
        ui.divider({}),
        heading(t("panel.config")),
        ...settings(app, scope.config),
      ]);
    },
  };
}

module.exports = { detailsPanel };
