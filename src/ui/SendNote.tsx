import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { canSendNotes, sendNote } from "./note";

/*
 * Send a note: a button that opens a short form, whose note goes to the
 * site's maker by email (see note), with a link to what it is about if the
 * box is left ticked. Nothing at all until the site can send one: see
 * canSendNotes, for whatever says what the button is for.
 */

interface Props {
  /** What the link is to, as the box to tick says it: "this design". */
  about: string;
  /** The link, made as the note is sent. */
  link: () => string | undefined;
  /** How far the knitting has got, sent with the link, where the link doesn't say. */
  progress?: () => string;
  className?: string;
  children?: ReactNode;
}

export function SendNote({ about, link, progress, className, children = "Send a note" }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<"writing" | "sending" | "sent" | "failed">("writing");
  const [why, setWhy] = useState("");
  const title = useId();
  if (!canSendNotes()) return null;

  const open = () => {
    // A note sent, or one that didn't go, is behind it: what is written stays, to send again.
    if (state === "sent" || state === "failed") setState("writing");
    dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setState("sending");
    try {
      const ticked = form.get("with") !== null;
      await sendNote({ message: text("message"), name: text("name"), email: text("email"), link: ticked ? link() : undefined, progress: ticked ? progress?.() : undefined });
      element.reset();
      setState("sent");
    } catch (error) {
      setWhy(error instanceof Error ? error.message : String(error));
      setState("failed");
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={open}>{children}</button>
      {createPortal(
        <dialog ref={dialog} className="sheet note-sheet" aria-labelledby={title}>
          <form onSubmit={send} hidden={state === "sent"}>
            <h2 id={state === "sent" ? undefined : title}>Send a note</h2>
            <p className="note first">Something not right, an idea, or a jumper you've knitted: it goes to the site's maker, by email.</p>
            <label className="field">
              <span>Your note</span>
              <textarea name="message" required maxLength={4000} rows={6} />
            </label>
            <label className="field">
              <span>Your name, if you like</span>
              <input name="name" maxLength={100} autoComplete="name" />
            </label>
            <label className="field">
              <span>Your email, for a reply</span>
              <input name="email" type="email" maxLength={200} autoComplete="email" />
            </label>
            <label className="check">
              <input type="checkbox" name="with" defaultChecked />
              With the link to {about}{progress ? ", and how far it has got" : ""}
            </label>
            {state === "failed" && <p className="note error" role="alert">It didn't send: {why}. Try again in a moment.</p>}
            <div className="sheet-actions">
              <button type="button" className="button ghost" onClick={close}>Cancel</button>
              <button type="submit" className="button" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send"}</button>
            </div>
            <p className="note">Sent through Web3Forms. Your email, if you give it, is only for a reply.</p>
          </form>
          {state === "sent" && (
            <div role="status">
              <h2 id={title}>Thank you</h2>
              <p className="note first">Your note is on its way.</p>
              <div className="sheet-actions">
                <button type="button" className="button" onClick={close} autoFocus>Close</button>
              </div>
            </div>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
