import Link from "next/link";

export function MessageReturn({inbox}:{inbox:string}){
  return <nav aria-label="返回工作台或消息" className="inline-flex shrink-0 items-center gap-3 bg-onyx px-3 py-2 text-sm font-bold text-mist">
    <Link href="/studio" className="text-accent hover:underline">← 返回工作台</Link>
    <Link href={inbox} className="hover:underline">返回消息</Link>
  </nav>;
}
