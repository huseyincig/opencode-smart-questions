const plugin = require("@opencode/plugin");
const { createStore } = require("./lib/store");
const { createStrings } = require("./lib/strings");
const { composerPill } = require("./lib/pill");
const { detailsPanel } = require("./lib/panel");
const { toastVariant } = require("./lib/view");

module.exports = plugin.defineWindow((ctx) => {
  const i18n = ctx.GetService("I18n");
  const t = createStrings(i18n);
  const redraw = ctx.CreateSignal();
  /** @type {Contribution[]} */
  const contributions = [];
  const store = createStore({
    server: ctx.GetService("Server"),
    sessions: ctx.GetService("Sessions"),
    notify() {
      redraw.Fire();
      for (const contribution of contributions) contribution.Refresh();
    },
  });
  const app = {
    store,
    t,
    /** @param {string | null} outcome */
    toast(outcome) {
      if (outcome) ctx.GetService("Toast").Show({ title: t(`outcome.${outcome}`), variant: toastVariant(outcome) });
    },
    openPanel: () => ctx.GetService("Layout").OpenPanel("details"),
    /** @param {number} ms */
    time: (ms) => (i18n ? i18n.Date(ms, "monthDayTime") : new Date(ms).toISOString()),
  };

  contributions.push(ctx.AddComposerPill(composerPill(app)), ctx.AddPanel(detailsPanel(app)));
  ctx.AddCommand({
    id: "cancel",
    title: t("command.cancel"),
    description: t("command.cancelDescription"),
    section: "session",
    requiresSession: true,
    run: async () => app.toast(await store.cancelRouted()),
  });
  ctx.Disposing.Connect(() => store.dispose());
});
