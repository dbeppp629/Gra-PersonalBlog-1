import type { Comment } from "@/lib/types";

/** 按分支先后展开，保持顶层原排序，同级回复由早到晚。深层讨论不使用递归。 */
export function commentTree(comments: Comment[], folded: Set<string>) {
  const byId = new Map(comments.map(c => [c.id,c]));
  const groups = new Map<string,Comment[]>();
  const roots: Comment[] = [];
  for (const c of comments) {
    if (!c.parentId || !byId.has(c.parentId)) roots.push(c);
    else {
      const group = groups.get(c.parentId) ?? [];
      group.push(c);
      groups.set(c.parentId,group);
    }
  }
  for (const group of groups.values()) group.sort((a,b) => Date.parse(a.createdAt)-Date.parse(b.createdAt));
  const stack = roots.reverse().map(comment => ({ comment,depth:0 }));
  const rows = [];
  while (stack.length) {
    const row = stack.pop()!;
    const children = groups.get(row.comment.id) ?? [];
    rows.push({ ...row, direct: children.length });
    if (!folded.has(row.comment.id)) {
      for (let i=children.length-1;i>=0;i--) stack.push({comment:children[i], depth:row.depth+1});
    }
  }
  return { byId, rows };
}

type DisplayOptions = {
  sort: "newest" | "oldest" | "likes";
  replyLimit: number;
};

/** 以一级评论为单位限制展开数。多级回复共用一个额度，保留原始 parentId 供定位。 */
export function discussionRows(comments: Comment[], pin: string, options: DisplayOptions, expanded: ReadonlyMap<string, boolean>) {
  const { byId, rows } = commentTree(comments, new Set());
  type Row = typeof rows[number];
  const threads: { root: Row; replies: Row[] }[] = [];
  const rootById = new Map<string, string>();
  for (const row of rows) {
    if (!row.depth) threads.push({ root: row, replies: [] });
    const thread = threads[threads.length - 1];
    rootById.set(row.comment.id, thread.root.comment.id);
    if (row.depth) thread.replies.push(row);
  }
  const chronological = (a: Row, b: Row) => Date.parse(a.comment.createdAt) - Date.parse(b.comment.createdAt);
  threads.sort(({root: a}, {root: b}) =>
    Number(b.comment.id === pin) - Number(a.comment.id === pin)
    || (options.sort === "likes" ? b.comment.likes - a.comment.likes : 0)
    || (options.sort === "oldest" ? chronological(a, b) : chronological(b, a))
  );
  const visible = threads.flatMap(({ root, replies }) => {
    replies.sort(chronological);
    const override = expanded.get(root.comment.id);
    const count = override === undefined ? options.replyLimit : override ? -1 : 0;
    const shown = count < 0 ? replies : replies.slice(0, count);
    return [
      { ...root, total: replies.length, hidden: replies.length - shown.length },
      ...shown.map(row => ({ ...row, total: 0, hidden: 0 })),
    ];
  });
  return { rows: visible, byId, rootById };
}
