/** 在元素中心向四周迸发一组 emoji（尊重“减少动态效果”） */
export function burst(origin: HTMLElement, emoji: string, count = 9) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const rect = origin.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < count; i++) {
    const el = document.createElement("span");
    el.textContent = emoji;
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = `position:fixed;left:${cx}px;top:${cy}px;z-index:120;pointer-events:none;font-size:${18 + Math.random() * 16}px;line-height:1`;
    document.body.appendChild(el);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
    const dist = 60 + Math.random() * 70;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist - 40;
    el
      .animate(
        [
          { transform: "translate(-50%,-50%) scale(.3)", opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.1) rotate(${dx}deg)`, opacity: 1, offset: 0.6 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 50}px)) scale(.6)`, opacity: 0 },
        ],
        { duration: 900 + Math.random() * 300, easing: "cubic-bezier(.2,.8,.3,1)" },
      )
      .finished.then(() => el.remove());
  }
}