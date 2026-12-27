import type { StreamEvent } from "../../models/bridge.js";
import type { JobName, Jobs, OpArgs, OpName, OpResult } from "../../models/ops.js";
import type { Child, DialogButton, Field, MenuEntry, ToastAction } from "../models/ui.js";
import { btn, h, icon } from "./dom.js";
import { strip } from "./format.js";
import { gc, inPast, live } from "./live.js";
import { K } from "./platform.js";

/* Messages, menus, dialogs, and actions that say how they went. */
const over = () => document.getElementById("over")!;
export function toast(text: string, kind = "", act?: ToastAction) {
  const box = document.querySelector(".toasts") || over().appendChild(h("div", { class: "toasts", role: "status" }));
  const t: HTMLDivElement = h(
    "div",
    { class: "toast " + kind },
    kind && icon(kind === "bad" ? "warn" : "check"),
    h("span", text),
    act &&
      h(
        "button",
        {
          onclick: () => {
            t.remove();
            act[1]();
          },
        },
        act[0],
      ),
    h("button", { "aria-label": "Close", onclick: () => t.remove() }, icon("x", 13)),
  );
  box.append(t);
  setTimeout(() => t.remove(), kind === "bad" ? 9000 : 3800);
}
export const oops = (e: unknown) => toast(String((e as Error)?.message || e), "bad");
export function menu(at: Element | MouseEvent, items: MenuEntry[]) {
  document.querySelector(".pop.menu")?.remove();
  const close = () => {
    m.remove();
    removeEventListener("pointerdown", out, true);
    removeEventListener("keydown", key, true);
    removeEventListener("blur", close);
  };
  const out = (e: Event) => {
      if (!m.contains(e.target as Node)) close();
    },
    bs = () => [...m.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
    const l = bs(),
      i = l.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      l[(i + 1) % l.length]?.focus();
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      l[(i - 1 + l.length) % l.length]?.focus();
    }
  };
  const m = h(
    "div",
    { class: "pop menu", role: "menu" },
    (items.filter(Boolean) as Exclude<MenuEntry, false | null | undefined | "" | 0>[]).map((i) =>
      i === "-"
        ? h("div", { class: "msep" })
        : i.head
          ? h("div", { class: "mh" }, i.head)
          : h(
              "button",
              {
                class: "mi" + (i.bad ? " bad" : ""),
                role: "menuitem",
                disabled: i.disabled,
                onclick: () => {
                  close();
                  i.run!();
                },
              },
              icon(i.icon || "right"),
              h("span", i.label),
              i.on && icon("check", 14),
              i.k && h("span", { class: "k" }, K(i.k)),
            ),
    ),
  );
  over().append(m);
  const r =
      "getBoundingClientRect" in at
        ? at.getBoundingClientRect()
        : { left: at.clientX, right: at.clientX, bottom: at.clientY, top: at.clientY },
    w = m.offsetWidth,
    H = m.offsetHeight;
  m.style.left =
    Math.max(8, Math.min(innerWidth - w - 8, "getBoundingClientRect" in at && r.left + w > innerWidth - 8 ? r.right - w : r.left)) + "px";
  m.style.top = (r.bottom + 4 + H > innerHeight - 8 ? Math.max(8, r.top - H - 4) : r.bottom + 4) + "px";
  setTimeout(() => {
    addEventListener("pointerdown", out, true);
    addEventListener("keydown", key, true);
    addEventListener("blur", close);
  });
  return close;
}
export function dialog<T = any>(title: string, body: Child, buttons: DialogButton[], { wide }: { wide?: boolean } = {}): Promise<T | null> {
  return new Promise((done) => {
    const end = (v: any) => {
      d.close();
      d.remove();
      done(v);
    };
    const d = h(
      "dialog",
      {
        class: "dlg" + (wide ? " wide" : ""),
        oncancel: (e) => {
          e.preventDefault();
          end(null);
        },
      },
      h("h3", title),
      h("div", { class: "dlg-b" }, body),
      h(
        "div",
        { class: "dlg-f" },
        buttons.map(
          (b) =>
            (b.el = btn(
              b.label,
              () => {
                const v = b.value ? b.value() : true;
                if (v !== undefined) end(v);
              },
              { kind: b.kind },
            )),
        ),
      ),
    );
    d.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !/TEXTAREA|BUTTON/.test((e.target as Element).tagName)) {
        e.preventDefault();
        const b = buttons.at(-1)!.el!;
        if (!b.disabled) b.click();
      }
    });
    over().append(d);
    d.showModal();
    (d.querySelector<HTMLElement>("[autofocus]") || buttons[0].el!).focus();
  });
}
/* Asks first. `type` makes the person type a word, for things that can't be undone. */
export const sure = (
  title: string,
  text: Child,
  label: string,
  { kind = "danger", type }: { kind?: string; type?: string } = {},
): Promise<boolean | null> => {
  const i: HTMLInputElement | "" | undefined =
    type &&
    h("input", {
      class: "in",
      autofocus: true,
      "aria-label": "Type " + type,
      oninput: () => {
        b[1].el!.disabled = (i as HTMLInputElement).value.trim() !== type;
      },
    });
  const b: DialogButton[] = [
    { label: "Cancel", value: () => null },
    { label, kind },
  ];
  const p = dialog(title, [text && h("p", text), type && h("p", { class: "mut" }, "Type ", h("b", type), " to go on."), i], b);
  if (type) b[1].el!.disabled = true;
  return p;
};
export const ask = (title: string, fields: Field[], label = "Save"): Promise<Record<string, string> | null> => {
  const el = fields.map((f) =>
    f.options
      ? h(
          "select",
          { class: "in" },
          f.options.map((o) => h("option", { value: o[0] ?? o, selected: (o[0] ?? o) === f.value }, o[1] ?? o)),
        )
      : h("input", {
          class: "in" + (f.mono ? " mono" : ""),
          type: f.type || "text",
          value: f.value ?? "",
          placeholder: f.hint || "",
          autofocus: f === fields[0],
          spellcheck: "false",
        }),
  );
  return dialog(
    title,
    h(
      "div",
      { class: "form" },
      fields.map((f, i) => h("label", h("span", f.label), el[i])),
    ),
    [
      { label: "Cancel", value: () => null },
      {
        label,
        kind: "primary",
        value: () => {
          const v = Object.fromEntries(fields.map((f, i) => [f.key, el[i].value.trim()]));
          const miss = fields.findIndex((f) => !f.optional && !v[f.key]);
          if (miss >= 0) {
            el[miss].focus();
            return undefined;
          }
          return v;
        },
      },
    ],
  );
};
export const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast("Copied", "ok"));
/* Runs an action, says how it went, and stops the button being pressed twice. */
export async function act<K extends OpName>(
  name: K,
  args?: OpArgs<K>,
  done?: string,
  el?: HTMLButtonElement | null,
): Promise<OpResult<K> | boolean | undefined> {
  if (inPast()) return false;
  if (el) {
    if (el.disabled) return;
    el.disabled = true;
    el.classList.add("busy");
  }
  try {
    const r = await gc.op(name, args);
    if (done) toast(done, "ok");
    return r === "" ? true : (r ?? true);
  } catch (e) {
    oops(e);
    return false;
  } finally {
    if (el) {
      el.disabled = false;
      el.classList.remove("busy");
    }
  }
}
/* A longer job: its output in a panel, live. */
export async function job<K extends JobName>(title: string, name: K, args: Jobs[K]): Promise<boolean> {
  if (inPast()) return false;
  const pre = h("pre", { class: "out" }),
    st = h("span", { class: "mut" }, "Working…"),
    spin = h("i", { class: "spin" }),
    b: DialogButton[] = [{ label: "Hide" }];
  let id: string | undefined,
    end!: (ok: boolean) => void,
    buf: StreamEvent[] = [];
  const off = live.on("job", (m) => {
    if (!id) return buf.push(m);
    if (m.id !== id) return;
    if (m.d) {
      const low = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
      pre.append(strip(m.d));
      if (pre.textContent.length > 4e5) pre.textContent = pre.textContent.slice(-2e5);
      if (low) pre.scrollTop = 1e9;
    }
    if (m.end) {
      off();
      spin.remove();
      st.textContent = m.code ? "Failed. " + (m.err || "") : "Done";
      st.className = m.code ? "bad-t" : "ok-t";
      b[0].el!.lastChild!.textContent = "Close";
      if (!st.isConnected) toast(title + (m.code ? " failed" : " finished"), m.code ? "bad" : "ok");
      end(!m.code);
    }
  });
  const done = new Promise<boolean>((r) => (end = r));
  dialog(title, [h("div", { class: "row" }, spin, st), pre], b, { wide: true });
  try {
    id = await gc.job(name, args, title);
    const e = buf;
    buf = [];
    e.forEach((m) => live.fire("job", m));
  } catch (e) {
    off();
    spin.remove();
    st.textContent = (e as Error).message;
    st.className = "bad-t";
    end(false);
  }
  return done;
}
