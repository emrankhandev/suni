import { el } from "../dom.js";
import { attachHold } from "../idle.js";
import { hasPassword, setPassword } from "../auth.js";
import { getLibrary, save } from "../state.js";

const root = () => document.getElementById("lock-root");

export function clearLock() {
  root().replaceChildren();
}

export function renderIdleLock({ holdMs, onUnlocked, onParent }) {
  const target = el("div.hold-target", {
    role: "button",
    tabindex: "0",
    "aria-label": "Keep watching. Press Enter or Space to continue.",
    "aria-describedby": "hold-help",
  }, el("span.hold-label", { text: "Hold" }));

  const lock = el("div.lock", {
    "aria-modal": "true",
    role: "dialog",
    "aria-labelledby": "idle-title",
    "aria-describedby": "idle-body",
  },
    el("div.lock-inner",
      el("div.lock-emoji", { "aria-hidden": "true", text: "🌜" }),
      el("h1", { id: "idle-title", text: "Still there?" }),
      el("p", { id: "idle-body", text: "Press and hold the circle to keep watching." }),
      el("p.hold-help", { id: "hold-help", text: "Using a keyboard? Press Enter or Space once — no need to hold." }),
      target,
      el("div.lock-actions",
        el("button.btn.btn-ghost", { type: "button", text: "Parent", onClick: onParent })
      )
    )
  );

  root().replaceChildren(lock);

  let done = false;
  const hold = attachHold(target, {
    durationMs: holdMs,
    onComplete: () => {
      if (done) return;
      done = true;
      hold.destroy();
      onUnlocked();
    },
  });

  target.focus({ preventScroll: true });
  return { destroy: () => { done = true; hold.destroy(); clearLock(); } };
}

export function renderTimeUpLock({ onParent }) {
  const lock = el("div.lock", {
    "aria-modal": "true",
    role: "dialog",
    "aria-labelledby": "timeup-title",
    "aria-describedby": "timeup-body",
    tabindex: "-1",
  },
    el("div.lock-inner",
      el("div.lock-emoji", { "aria-hidden": "true", text: "⏰" }),
      el("h1", { id: "timeup-title", text: "Time's up for today" }),
      el("p", { id: "timeup-body", text: "You used all of today's watching time. Come back tomorrow — or ask a grown-up." }),
      el("div.lock-actions",
        el("button.btn.btn-primary", { type: "button", text: "Parent", onClick: onParent })
      )
    )
  );

  root().replaceChildren(lock);
  // Focus the dialog itself so the heading and body are announced first.
  lock.focus({ preventScroll: true });
}

/* ---------- First-run setup wizard ---------- */

export function renderSetupWizard({ onComplete }) {
  clearLock();
  const host = root();
  // Starts empty so the placeholder ("e.g. Pebble, Wooble, Marble") is visible.
  // "Pebble" is only the fallback when nothing is typed.
  const state = { step: 0, appName: "", password: "", dailyLimit: 30 };

  const steps = [
    {
      title: "Let's give it a name",
      sub: "The name shows at the top of the app. Pick something your kid will recognise — you can change it later in the parent area.",
      render(body, next) {
        const name = el("input.input", { type: "text", placeholder: "e.g. Pebble, Wooble, Marble", maxlength: "40", value: state.appName });
        const submit = el("button.btn.btn-primary", {
          type: "button",
          text: "Continue",
          onClick: () => {
            state.appName = name.value.trim().slice(0, 40);
            next();
          },
        });
        body.append(
          el("div.field", el("label", { text: "App name" }), name),
          el("div.wizard-actions", submit)
        );
      },
    },
    {
      title: "Let's set this up",
      sub: "First, choose a password. It protects the parent area, and it's what unlocks the app when time is up.",
      render(body, next) {
        const pass = el("input.input", { type: "password", autocomplete: "new-password", placeholder: "At least 4 characters" });
        const confirm = el("input.input", { type: "password", autocomplete: "new-password", placeholder: "Type it again" });
        const error = el("div.wizard-field-error");
        pass.dataset.testid = "wizard-password";
        const submit = el("button.btn.btn-primary", {
          type: "button",
          text: "Continue",
          onClick: async () => {
            error.textContent = "";
            if (pass.value.length < 4) { error.textContent = "Use at least 4 characters."; return; }
            if (pass.value !== confirm.value) { error.textContent = "The two passwords don't match."; return; }
            state.password = pass.value;
            next();
          },
        });
        body.append(
          el("div.field", el("label", { text: "Password" }), pass),
          el("div.field", el("label", { text: "Confirm password" }), confirm),
          error,
          el("div.wizard-actions", submit)
        );
      },
    },
    {
      title: "How much watching time each day?",
      sub: "The clock only counts while a video is actually playing. Browsing is free, and it resets each morning.",
      render(body, next) {
        const output = el("div.stat-value", { text: "30 min" });
        const range = el("input", {
          type: "range",
          min: "5",
          max: "120",
          step: "5",
          value: "30",
          onInput: (event) => {
            state.dailyLimit = Number(event.target.value);
            output.textContent = `${state.dailyLimit} min`;
          },
        });
        body.append(
          el("div.stat", el("div.stat-label", { text: "Daily limit" }), output),
          el("div.field", { style: { marginTop: "16px" } }, range),
          el("div.wizard-actions",
            el("button.btn.btn-ghost", { type: "button", text: "Back", onClick: () => go(1) }),
            el("button.btn.btn-primary", { type: "button", text: "Finish setup", onClick: next })
          )
        );
      },
    },
  ];

  function go(step) {
    state.step = step;
    render();
  }

  function render() {
    const step = steps[state.step];
    const body = el("div");
    const lock = el("div.lock",
      el("div.wizard-shell",
        el("header.wizard-header",
          el("h1.wizard-heading",
            "Make your ",
            el("span.wizard-kid", { text: "kid" }),
            el("br"),
            "Consumer to Creator"
          )
        ),
        el("div.wizard",
          el("div.wizard-progress", steps.map((_, index) => el("div.wizard-dot", { class: index <= state.step ? "on" : null }))),
          el("h2.wizard-title", { text: step.title }),
          el("p.step-sub", { text: step.sub }),
          body
        )
      )
    );
    host.replaceChildren(lock);

    step.render(body, async () => {
      if (state.step < steps.length - 1) {
        go(state.step + 1);
        return;
      }
      await setPassword(state.password);
      const lib = getLibrary();
      lib.settings.appName = state.appName || "Pebble";
      lib.settings.dailyLimitMinutes = state.dailyLimit;
      save({ immediate: true });
      clearLock();
      onComplete?.();
    });

    // Guide the eye to the next action, after the step has filled the body.
    // A text field wins while there is one; on the final (slider) step the
    // primary button is focused instead, so finishing is a single Enter away.
    const textField = body.querySelector('input:not([type="range"]):not([type="checkbox"])');
    const primary = body.querySelector(".wizard-actions .btn-primary");
    window.setTimeout(() => {
      if (textField) textField.focus();
      else primary?.focus();
    }, 50);
  }

  render();
}

export function requireSetup() {
  return !hasPassword();
}
