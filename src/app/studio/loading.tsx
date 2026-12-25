export default function StudioLoading() {
  return (
    <div role="status" className="motion-safe:animate-pulse">
      <span className="sr-only">正在加载工作台页面</span>
      <div className="mb-8 h-12 w-44 bg-accent" />
      <div className="border-t-4 border-ink pt-6">
        <div className="h-12 bg-surface" />
        <div className="mt-5 h-48 bg-surface" />
      </div>
    </div>
  );
}
