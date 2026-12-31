const ui = require("@opencode/ui");

// Phases in which a cancel can still mean something; during submitting the server may answer too_late.
const CANCELLABLE = ["evaluating", "countdown", "submitting"];
const SUCCESS = ["cancelled", "replied"];
const DANGER = ["failed", "unavailable"];

/** @param {number} seconds */
function clockText(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** @param {string} outcome @returns {ToastVariant} */
function toastVariant(outcome) {
  if (SUCCESS.includes(outcome)) return "success";
  return DANGER.includes(outcome) ? "error" : "default";
}

/** @param {any} state @returns {string[]} */
function choiceLines(state) {
  if (state.choices && state.choices.length) {
    return state.choices.map((/** @type {any} */ choice) => {
      const answer = choice.labels.join(", ");
      const line = answer ? `${choice.question}: ${answer}` : choice.question;
      return choice.description ? `${line}\n${choice.description}` : line;
    });
  }
  return state.decision ? state.decision.recommended : [];
}

/**
 * The Cancel and Answer now buttons, bound to the form as drawn.
 * @param {any} app
 * @param {any} scope
 * @param {boolean} stacked
 * @param {(outcome: string | null) => void} report
 */
function actions(app, scope, stacked, report) {
  const state = scope.state;
  if (!state || !CANCELLABLE.includes(state.phase)) return null;
  const { formID, generation } = state;
  const busy = scope.busyAction !== null;
  const layout = stacked ? ui.col : ui.row;
  return layout({ key: "actions", gap: 8, wrap: !stacked }, [
    ui.button({
      key: "cancel",
      text: app.t("action.cancel"),
      variant: "neutral",
      disabled: busy,
      loading: scope.busyAction === "cancel",
      onPress: async () => report(await app.store.cancel(scope, formID, "gui")),
    }),
    state.phase === "countdown" &&
      ui.button({
        key: "reply",
        text: app.t("action.replyNow"),
        variant: "primary",
        disabled: busy,
        loading: scope.busyAction === "replyNow",
        onPress: async () => report(await app.store.replyNow(scope, formID, generation)),
      }),
  ]);
}

module.exports = { actions, choiceLines, clockText, toastVariant };
