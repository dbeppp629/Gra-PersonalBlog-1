/**
 * 全局 TypeScript 类型定义
 * 涵盖博客文章、评论、评分、用户等核心数据模型
 */

/** 文章接口 */
export interface Article {
  /** 文章唯一标识 slug（用于 URL） */
  slug: string;
  /** 文章标题 */
  title: string;
  /** 文章摘要 */
  excerpt: string;
  /** 文章正文（HTML 富文本） */
  content: string;
  /** 封面图 URL */
  coverImage?: string;
  /** 标签列表 */
  tags: string[];
  /** 作者信息 */
  author: Author;
  /** 发布时间（ISO 字符串） */
  publishedAt: string;
  /** 更新时间（ISO 字符串） */
  updatedAt?: string;
  /** 阅读时长（分钟） */
  readingTime: number;
  /** 浏览量 */
  views: number;
  /** 评论数 */
  commentCount: number;
  /** 平均评分（0-5） */
  rating: number;
  /** 评分人数 */
  ratingCount: number;
}

/** 作者接口 */
export interface Author {
  /** 作者名 */
  name: string;
  /** 头像 URL */
  avatar?: string;
  /** 个人简介 */
  bio?: string;
}

/** 评论接口 */
export interface Comment {
  /** 评论唯一 ID */
  id: string;
  /** 关联文章的 slug */
  articleSlug: string;
  /** 父评论 ID（回复某条评论时存在） */
  parentId?: string;
  /** 评论者昵称 */
  nickname: string;
  /** 是否为博主本人（由服务端依据登录会话判定，用于展示博主标识） */
  isAuthor?: boolean;
  /** 评论者邮箱（可选，不公开显示） */
  email?: string;
  /** 评论内容 */
  content: string;
  /** 引用的正文段落文字（段落评价时存在） */
  quote?: string;
  /** 引用段落锚点 ID（正文中的 data-block-id） */
  anchorId?: string;
  /** 评论时间（ISO 字符串） */
  createdAt: string;
  /** 点赞数 */
  likes: number;
}

/** 标签接口 */
export interface Tag {
  /** 标签名 */
  name: string;
  /** 标签颜色（Tailwind 色值名） */
  color: string;
  /** 使用次数 */
  count: number;
}
