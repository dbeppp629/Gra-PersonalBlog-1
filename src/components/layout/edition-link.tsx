"use client";

import Link from "next/link";
import { useEffect, useRef, type ComponentProps } from "react";

type Position = { list: string; article: string; id: string; offset: number };
let position: Position | undefined;
let running: ViewTransition | undefined;

function waitForPage(path: string, id?: string) {
  return new Promise<void>((resolve) => {
    const done = () => {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const check = () => {
      const page = document.querySelector<HTMLElement>("main[data-page]");
      if (page?.dataset.page !== path) return;
      if (id ? document.getElementById(id) : page.querySelector(".about-board, .masthead, #reading-title, .index-heading, .mag-link")) done();
    };
    const observer = new MutationObserver(check);
    const timer = setTimeout(done, 120);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-page"] });
    check();
  });
}

function turnPage(target: URL, navigate = false, card?: HTMLElement | null) {
  const root = document.documentElement;
  const from = document.querySelector<HTMLElement>("main[data-page]")?.dataset.page;
  const path = target.pathname;
  if (!from || from === path || root.hasAttribute("data-eclipse") || !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

  const back = position?.article === from && position.list === path + target.search ? position : undefined;
  const id = back?.id ?? (target.hash.startsWith("#article-") ? decodeURIComponent(target.hash.slice(1)) : undefined);
  const mode = card ? "read" : id ? "close" : path === "/" ? "previous" : "next";
  running?.skipTransition();
  root.dataset.turn = mode;
  const marked: HTMLElement[] = [];
  function mark(container?: HTMLElement | null) {
    for (const [selector, name] of [["h2", "edition-title"], ["img", "edition-cover"]]) {
      // A body image used as a thumbnail has no matching detail cover.
      if (selector === "img" && !container?.hasAttribute("data-has-cover")) continue;
      const node = container?.querySelector<HTMLElement>(selector);
      if (!node) continue;
      const rect = node.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= innerHeight) continue;
      node.style.viewTransitionName = name;
      marked.push(node);
    }
  }
  mark(card);
  const clear = () => {
    for (const node of marked) node.style.viewTransitionName = "";
    if (running === transition) {
      delete root.dataset.turn;
      running = undefined;
    }
  };
  let transition: ViewTransition;
  try {
    transition = document.startViewTransition(async () => {
      await waitForPage(path, id);
      // 慢请求交给路由继续加载，避免冻结旧页面。
      if (location.pathname !== path || running !== transition) {
        transition.skipTransition();
        return;
      }
      const destination = id ? document.getElementById(id) : null;
      if (destination) {
        window.scrollBy({ top: destination.getBoundingClientRect().top - (back?.offset ?? 96), behavior: "instant" });
        mark(destination);
      } else if (navigate && !target.hash) {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    });
    running = transition;
    void transition.ready.catch(() => {});
    void transition.finished.then(clear, clear);
    return true;
  } catch {
    clear();
    return false;
  }
}

// Browser history stays under Next's control. Capture the outgoing sheet before it unmounts.
export function useEditionHistory() {
  useEffect(() => {
    const onPop = () => {
      const from = document.querySelector<HTMLElement>("main[data-page]")?.dataset.page;
      if ((from === position?.article && position?.list === location.pathname + location.search) ||
          (from === "/" && location.pathname === "/about") || (from === "/about" && location.pathname === "/")) {
        turnPage(new URL(location.href));
      }
    };
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  }, []);
}

export function EditionLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate" | "ref"> & { href: string }) {
  const anchor = useRef<HTMLAnchorElement>(null);
  return <Link {...props} href={href} ref={anchor} onNavigate={() => {
    const target = new URL(href, location.href);
    const card = anchor.current?.closest<HTMLElement>("[data-article-slug]");
    if (card) {
      position = { list: location.pathname + location.search, article: target.pathname, id: card.id, offset: card.getBoundingClientRect().top };
    }
    // 同步启动快照，Link 在同一次点击内发出路由请求。
    turnPage(target, true, card);
  }} />;
}
