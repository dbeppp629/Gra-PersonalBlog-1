"use client";

import { useEffect, useRef, useState } from "react";
import { activity } from "./activity";
import { SidebarResults } from "./sidebar-results";
import type { SearchResults } from "@/lib/server/site-search";

import { Search, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/** 可搜索文章的最小数据结构（由服务端序列化传入） */
export interface SearchableArticle {
  slug: string;
  title: string;
  excerpt: string;
  tags: string[];
  date: string;
}

export function SidebarSearch() {
  const [query, setQuery] = useState("");
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const term = query.trim();
  const endpoint = "/api/search?q=" + encodeURIComponent(term) + "&scope=articles";
  const [response, setResponse] = useState<{ endpoint: string; data?: SearchResults }>();
  useEffect(() => {
    if (!term || !focused) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await fetch(endpoint, { signal: controller.signal });
        if (!result.ok) throw Error();
        const data: SearchResults = await result.json();
        if (!controller.signal.aborted) setResponse({ endpoint, data });
      } catch {
        if (!controller.signal.aborted) setResponse({ endpoint });
      }
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, focused, endpoint]);

  useEffect(()=>{
    if(!focused || !term || !response?.data || response.endpoint!==endpoint)return;
    const timer=setTimeout(()=>activity({type:"search",term}),1100);
    return ()=>clearTimeout(timer);
  },[term,focused,response,endpoint]);

  /** 选中结果后清空输入并收起结果 */
  const handlePick = () => {
    setQuery("");
    inputRef.current?.blur();
    setFocused(false);
  };

  const showResults = focused && !!term;

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setQuery("");
          inputRef.current?.focus();
        }
      }}
    >
      {/* 搜索输入框 */}
      <form className="sidebar-search-box" role="search" onSubmit={e => {
        e.preventDefault();
        e.stopPropagation();
      }}>
        <label className="search-field">
          <span className="search-mark" aria-hidden="true">
            <Search size={20} strokeWidth={2.5} />
          </span>
          <input
            ref={inputRef}
            type="text"
            maxLength={80}
            value={query}
            onChange={(e) => {
              setFocused(true);
              setQuery(e.target.value);
            }}
            aria-label={t("search")}
            onFocus={() => setFocused(true)}
            placeholder={t("articleSearchPlaceholder")}
          />
        </label>
        {query && (
          <button
            type="button"
            onMouseDown={event => event.preventDefault()}
            onClick={() => { setQuery(""); inputRef.current?.focus(); }}
            className="search-clear"
            aria-label={t("clear")}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>

      {/* 仅在当前搜索框下方展示结果 */}
      {showResults && (
        response?.endpoint !== endpoint ? <p role="status" className="result-empty">搜索中…</p>
          : response.data ? <SidebarResults key={term} kind="search" query={term} results={response.data} onPick={handlePick} />
          : <p role="alert" className="result-empty">搜索失败，请稍后重试</p>
      )}
    </div>
  );
}
