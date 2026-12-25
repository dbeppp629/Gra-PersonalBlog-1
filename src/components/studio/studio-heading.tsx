import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export function StudioBackIcon() {
  return <ArrowLeft className="studio-back-icon" size={20} strokeWidth={2.5} aria-hidden="true" />;
}

export function StudioHeading({ title, count, children }: {
  title: string;
  count?: number;
  children?: React.ReactNode;
}) {
  return (
    <header className="studio-page-head">
      <Link href="/studio" className="folio-back"><StudioBackIcon />返回工作台</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="studio-heading">
          <span className="marker-title">{title}</span>
          {count !== undefined && <span className="studio-count">{count}</span>}
        </h1>
        {children}
      </div>
    </header>
  );
}
