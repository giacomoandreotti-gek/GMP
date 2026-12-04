import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Mostra i figli in una finestra di sistema separata (spostabile su un altro monitor e ridimensionabile).
 * Il contenuto resta renderizzato da React nella finestra principale tramite portale: stato e funzioni sono gli stessi.
 */
export function PopupWindow({ win, title, onClosed, children }: { win: Window; title: string; onClosed: () => void; children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const d = win.document;
    d.title = title;
    d.head.innerHTML = "";
    const meta = d.createElement("meta"); meta.setAttribute("charset", "utf-8"); d.head.appendChild(meta);
    // Copia fogli di stile (URL assoluti: la finestra parte da about:blank) e classi/variabili del documento principale.
    document.head.querySelectorAll("link[rel=stylesheet], style").forEach((el) => {
      if (el instanceof HTMLLinkElement) { const l = d.createElement("link"); l.rel = "stylesheet"; l.href = el.href; d.head.appendChild(l); }
      else d.head.appendChild(el.cloneNode(true));
    });
    d.documentElement.className = document.documentElement.className;
    d.documentElement.setAttribute("style", document.documentElement.getAttribute("style") ?? "");
    d.body.className = "popup-body";
    d.body.innerHTML = "";
    const root = d.createElement("div"); root.id = "popup-root"; root.className = "popup-root";
    d.body.appendChild(root);
    setHost(root);
    let done = false;
    const closed = () => { if (!done) { done = true; onClosed(); } };
    win.addEventListener("pagehide", closed);
    win.addEventListener("beforeunload", closed);
    const poll = window.setInterval(() => { if (win.closed) closed(); }, 700);
    return () => { done = true; window.clearInterval(poll); win.removeEventListener("pagehide", closed); win.removeEventListener("beforeunload", closed); };
  }, [win]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { win.document.title = title; } catch { /* finestra chiusa */ } }, [win, title]);
  return host ? createPortal(children, host) : null;
}
