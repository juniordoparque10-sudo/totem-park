function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

export function showClientEmailDialog({
  type = "info",
  title,
  message,
  oldEmail,
  newEmail
}) {
  return new Promise(resolve => {
    const previousFocus = document.activeElement;

    const overlay = make(
      "div",
      "portal-modal-backdrop client-email-dialog-overlay"
    );

    const panel = make(
      "section",
      "portal-modal client-email-dialog"
    );

    panel.setAttribute("role", "alertdialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", title);
    panel.tabIndex = -1;

    const symbol = type === "success"
      ? "\u2713"
      : type === "error"
        ? "!"
        : "\u2709";

    const header = make("div", "client-email-dialog-header");

    header.append(
      make("span", `client-email-dialog-icon ${type}`, symbol),
      make("h3", "", title)
    );

    panel.append(header);

    if (message) {
      panel.append(
        make("p", "client-email-dialog-message", message)
      );
    }

    if (oldEmail || newEmail) {
      const addresses = make("div", "client-email-dialog-addresses");

      if (oldEmail) {
        addresses.append(
          make("small", "", "E-mail atual"),
          make("div", "", oldEmail),
          make("span", "client-email-dialog-arrow", "\u2193")
        );
      }

      if (newEmail) {
        addresses.append(
          make("small", "", "Novo e-mail"),
          make("strong", "", newEmail)
        );
      }

      panel.append(addresses);
    }

    const actions = make(
      "div",
      "portal-modal-actions client-email-dialog-actions"
    );

    let finished = false;

    function finish(result) {
      if (finished) return;
      finished = true;

      overlay.removeEventListener("keydown", onKey);
      overlay.remove();

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }

      resolve(result);
    }

    function onKey(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(type !== "confirm");
      }

      if (event.key === "Tab") {
        const buttons = [...panel.querySelectorAll("button")];
        const first = buttons[0];
        const last = buttons.at(-1);

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    if (type === "confirm") {
      const cancel = make(
        "button",
        "client-modal-cancel client-email-dialog-secondary",
        "Cancelar"
      );

      cancel.type = "button";
      cancel.onclick = () => finish(false);
      actions.append(cancel);
    }

    const primary = make(
      "button",
      "client-email-dialog-primary",
      type === "confirm"
        ? "Confirmar alteração"
        : type === "success"
          ? "Concluir"
          : "Entendi"
    );

    primary.type = "button";
    primary.onclick = () => finish(true);

    actions.append(primary);
    panel.append(actions);
    overlay.append(panel);

    overlay.addEventListener("keydown", onKey);

    document.body.append(overlay);

    actions.querySelector("button").focus();
  });
}