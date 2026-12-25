export const shareLabels = {
  text: "随记", image: "图片", video: "本地视频", embed: "在线视频",
  music: "音乐", link: "网络集", movie: "影视", game: "游戏",
} as const;

export type ShareKind = keyof typeof shareLabels;
export const SHARE_KINDS = Object.keys(shareLabels) as ShareKind[];
