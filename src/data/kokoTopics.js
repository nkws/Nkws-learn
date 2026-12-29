// Conversation starters for 和Koko聊天. Shared by the screen (shows and speaks
// the opener) and the server (rebuilds the conversation from it), so a chat
// always starts from a fixed, reviewed line.
export const KOKO_TOPICS = [
  { id: "day", icon: "☀️", zh: "我的一天", en: "My day", opener: "你好！我是Koko。你今天做了什么？", starter: "我今天……" },
  { id: "food", icon: "🍜", zh: "好吃的", en: "Food", opener: "你好！我是Koko。你最喜欢吃什么？", starter: "我最喜欢吃……" },
  { id: "animals", icon: "🐼", zh: "动物", en: "Animals", opener: "你好！我是Koko。你喜欢什么动物？", starter: "我喜欢……" },
  { id: "play", icon: "⚽", zh: "玩一玩", en: "Play", opener: "你好！我是Koko。你喜欢玩什么？", starter: "我喜欢玩……" },
  { id: "family", icon: "🏠", zh: "我的家人", en: "Family", opener: "你好！我是Koko。你喜欢和家人做什么？", starter: "我喜欢和家人……" },
];

export const kokoTopicById = (id) => KOKO_TOPICS.find((t) => t.id === id) || null;

export const MAX_CHILD_CHARS = 200;
