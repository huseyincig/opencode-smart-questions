// Last-resort English copy of locales/en.json, for hosts where I18n is missing or fails.
/** @type {Record<string, string>} */
const EN = {
  "panel.title": "Smart Questions",
  "panel.description": "Auto-answer countdown, history and settings",
  "panel.loading": "Loading…",
  "panel.empty": "No active question",
  "panel.offline": "Connection lost. What you see may be out of date.",
  "panel.tuiOwner": "The countdown is run by the terminal UI, so this view may not show it.",
  "panel.choices": "Recommended answer",
  "panel.noChoice": "No recommended answer",
  "panel.agent": "Agent: {{name}}",
  "panel.reason": "Reason code: {{code}}",
  "panel.error": "Error code: {{code}}",
  "panel.cancelReason": "Cancelled by: {{reason}}",
  "panel.history": "Recent decisions",
  "panel.noHistory": "No decisions yet",
  "panel.config": "Effective settings",
  "panel.noConfig": "Settings are unavailable",
  "hint.countdown": "Typing in the question form does not stop the countdown. Press Cancel first.",
  "pill.evaluating": "Evaluating question…",
  "pill.countdown": "Auto-answer in {{time}}",
  "pill.pending": "Auto-answer pending",
  "pill.submitting": "Submitting answer…",
  "pill.manual": "Manual answer needed",
  "pill.unclassified": "Unclassified question",
  "pill.cancelled": "Auto-answer cancelled",
  "pill.error": "Auto-answer failed",
  "phase.evaluating": "Evaluating",
  "phase.countdown": "Counting down",
  "phase.submitting": "Submitting",
  "phase.manual": "Waiting for your answer",
  "phase.unclassified": "Unclassified",
  "phase.cancelled": "Cancelled",
  "phase.replied": "Answered",
  "phase.error": "Failed",
  "action.cancel": "Cancel",
  "action.replyNow": "Answer now",
  "action.details": "Details",
  "action.retry": "Retry",
  "command.cancel": "Cancel auto-answer",
  "command.cancelDescription": "Stop the countdown for the question in this session",
  "outcome.cancelled": "Auto-answer cancelled",
  "outcome.already_cancelled": "Auto-answer was already cancelled",
  "outcome.too_late": "Too late: the answer was already being submitted",
  "outcome.not_found": "No matching question was found",
  "outcome.replied": "Answer submitted",
  "outcome.stale_generation": "The countdown changed, so nothing was submitted",
  "outcome.not_pending": "The question is no longer pending",
  "outcome.not_eligible": "This question is not eligible for auto-answer",
  "outcome.failed": "The request did not go through",
  "outcome.unavailable": "The Smart Questions server is not reachable",
  "outcome.no_question": "No active question",
  "config.enabled": "Enabled",
  "config.timeoutMs": "Countdown",
  "config.includeSubagents": "Include subagents",
  "config.unclassifiedQuestionPolicy": "Unclassified questions",
  "config.unsupportedFieldPolicy": "Unsupported fields",
  "config.guidanceMode": "Guidance mode",
  "config.maxUnclassifiedRemediations": "Max remediation attempts",
  "config.fallbackToFirstOption": "Fall back to first option",
  "config.fallbackOnManual": "Fall back on manual questions",
  "config.recommendedMarkerCount": "Recommended markers",
  "config.manualMarkerCount": "Manual markers",
  "config.manualPatternCount": "Manual patterns",
  "value.yes": "Yes",
  "value.no": "No",
  "value.seconds": "{{count}} s"
};

/**
 * @param {I18nService | null | undefined} i18n
 * @returns {(key: string, args?: Record<string, any>) => string}
 */
function createStrings(i18n) {
  return (key, args) => {
    try {
      if (i18n && i18n.Has(key)) return i18n.T(key, args);
    } catch (error) {
      console.warn("smart-questions: I18n failed", error);
    }
    return (EN[key] || key).replace(/\{\{(\w+)\}\}/g, (_, name) => String((args && args[name]) ?? ""));
  };
}

module.exports = { EN, createStrings };
