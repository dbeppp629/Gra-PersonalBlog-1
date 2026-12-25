import Link from "next/link";

const periods = [7,14,30,0];
export function selectedPeriod(value?: string) {
  return periods.find(days => String(days) === value) ?? 30;
}

export function PeriodPicker({days,href}: {days:number;href:(days:number)=>string}) {
  return <nav className="reader-period" aria-label="统计范围">
    {periods.map(d => <Link key={d} href={href(d)} aria-current={days===d?"page":undefined}>
      <span>{d ? d+" 天":"全部"}</span>
    </Link>)}
  </nav>;
}
