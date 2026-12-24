import "./account.css";
import "./library.css";

interface Confirmation {
  section: string;
  title: string;
  detail: string;
  action: string;
  destructive?: boolean;
}

let pending: HTMLDialogElement | undefined;

export function dismissConfirmation() {
  pending?.dispatchEvent(new Event("cancel"));
}

// AI consent can be requested outside React, including from an open modal.
// A native dialog keeps focus in the topmost prompt and restores it on close.
export function askConfirmation(options: Confirmation): Promise<boolean> {
  if (pending) return Promise.resolve(false);
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "account-dialog cv-confirmation";
    dialog.setAttribute("aria-labelledby", "confirmation-title");
    dialog.setAttribute("aria-describedby", "confirmation-detail");

    const brand = document.createElement("div");
    brand.className = "account-brand";
    brand.textContent = "Joblyst / " + options.section;
    const title = document.createElement("h2");
    title.id = "confirmation-title";
    title.textContent = options.title;
    const detail = document.createElement("p");
    detail.id = "confirmation-detail";
    detail.textContent = options.detail;
    const actions = document.createElement("div");
    actions.className = "cv-name-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = options.destructive
      ? "delete-confirm"
      : "account-submit";
    accept.textContent = options.action;
    actions.append(cancel, accept);
    dialog.append(brand, title, detail, actions);

    function finish(confirmed: boolean) {
      if (pending !== dialog) return;
      pending = undefined;
      dialog.close();
      dialog.remove();
      resolve(confirmed);
    }
    cancel.onclick = () => finish(false);
    accept.onclick = () => finish(true);
    dialog.oncancel = (event) => {
      event.preventDefault();
      finish(false);
    };
    dialog.onclose = () => finish(false);
    pending = dialog;
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
