export type MessageRole = "user" | "optimus" | "reminder";

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  timestamp: string;
  retryWithWakeWord?: string;
  isError?: boolean;
}

export type ActiveTab = "chat" | "voice" | "commands";

export type SpeechLang = "en-IN" | "hi-IN";
