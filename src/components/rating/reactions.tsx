import { Flame, Heart, HeartHandshake, Laugh, Lightbulb, ThumbsUp } from "lucide-react";

// 表情字符仍是投票接口和历史数据中的标识。
export const reactions = [
  { emoji: "👍", label: "赞", icon: ThumbsUp },
  { emoji: "❤️", label: "喜欢", icon: Heart },
  { emoji: "😂", label: "有趣", icon: Laugh },
  { emoji: "🤔", label: "思考", icon: Lightbulb },
  { emoji: "😢", label: "感动", icon: HeartHandshake },
  { emoji: "🔥", label: "精彩", icon: Flame },
];

export function ReactionMark({ emoji }: { emoji: string }) {
  const reaction = reactions.find(item => item.emoji === emoji);
  if (!reaction) return <>{emoji}</>;
  const Icon = reaction.icon;
  return <><Icon aria-hidden="true" size={20} strokeWidth={2.5}/>{reaction.label}</>;
}
