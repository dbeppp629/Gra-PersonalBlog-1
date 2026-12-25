"use client";

import { useState } from "react";
import { X } from "lucide-react";

const slots = ["first", "second", "third"] as const;

export function PinnedArticles({options, initial}: {
  options: {slug: string; title: string}[];
  initial: string[];
}) {
  const [selected, setSelected] = useState(() =>
    initial.map(value => options.some(item => item.slug === value) ? value : "")
  );
  function choose(index: number, slug: string) {
    setSelected(previous => previous.map((value,i) => i === index ? slug : value));
  }
  return <div className="site-pins">
    {slots.map((key, i) => <div key={key}>
      <label htmlFor={key} className="font-mono font-bold">0{i + 1}</label>
      <select id={key} name={key} aria-label={`第 ${i+1} 篇置顶文章`} value={selected[i]}
        onChange={event => choose(i,event.target.value)}>
        <option value="">按发布时间</option>
        {options.map(item => <option value={item.slug} key={item.slug}
          disabled={item.slug !== selected[i] && selected.includes(item.slug)}>{item.title}</option>)}
      </select>
      <button type="button" disabled={!selected[i]} aria-label={`清除第 ${i+1} 项置顶`}
        onClick={()=>choose(i,"")}><X size={17}/></button>
    </div>)}
  </div>;
}
