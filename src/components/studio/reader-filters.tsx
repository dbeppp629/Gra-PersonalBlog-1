"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FilterSelect } from "./filter-select";

const identities = [
  { value: "", label: "全部身份" },
  { value: "confirmed", label: "已认领" },
  { value: "local", label: "本机身份" },
  { value: "active", label: "期间活跃" },
];

export function ReaderFilters({ days, type, query, count }: {
  days: number; type: string; query: string; count: number;
}) {
  const router = useRouter();
  const [q, setQuery] = useState(query);

  function filter(identity: string) {
    const params = new URLSearchParams({ days: String(days) });
    if (identity) params.set("type", identity);
    if (q.trim()) params.set("q", q.trim());
    router.push("/studio/readers?" + params.toString(), { scroll: false });
  }

  return (
    <form className="reader-filters" onSubmit={event => { event.preventDefault(); filter(type); }}>
      <h2 className="text-2xl font-black">访客目录 · {count}</h2>
      <FilterSelect label="访客类型" value={type} options={identities} onChange={filter} />
      <div className="reader-query">
        <input type="search" aria-label="按昵称搜索" value={q} onChange={e => setQuery(e.target.value)}
          maxLength={50} placeholder="按昵称搜索" />
        <button type="submit">搜索</button>
      </div>
    </form>
  );
}
