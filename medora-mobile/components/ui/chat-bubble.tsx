import { memo, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Copy, Check, RotateCcw } from 'lucide-react-native';

import type { AssistantMessage } from '@/lib/stores/assistant-store';
import { SimpleMarkdown } from './simple-markdown';

function formatTimestamp(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

interface ChatBubbleProps {
  message: AssistantMessage;
  /** Only the most recent assistant reply gets a regenerate action — regenerating an older one would leave a confusing gap in the conversation. */
  canRegenerate?: boolean;
  onRegenerate?: () => void;
}

/**
 * A single message in the Ask Medora conversation. User messages are
 * right-aligned, dark, plain text. Assistant messages are left-
 * aligned, light, markdown-rendered, and carry copy/regenerate actions
 * — professional message-bubble treatment in the ChatGPT/Perplexity
 * register the design brief asks for, without over-decorating a
 * screen that's fundamentally about trustworthy, readable text.
 */
export const ChatBubble = memo(function ChatBubble({ message, canRegenerate, onRegenerate }: ChatBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
    };
  }, []);

  async function handleCopy() {
    await Clipboard.setStringAsync(message.content);
    setCopied(true);
    copiedTimeoutRef.current = setTimeout(() => setCopied(false), 1500);
  }

  if (isUser) {
    return (
      <View className="mb-4 items-end">
        <View className="max-w-[85%] rounded-3xl rounded-tr-lg bg-ink px-4 py-3">
          <Text className="text-[15px] leading-6 text-white">{message.content}</Text>
        </View>
        <Text className="mt-1 mr-1 text-[11px] text-neutral-400">{formatTimestamp(message.createdAt)}</Text>
      </View>
    );
  }

  return (
    <View className="mb-4 items-start">
      <View
        className={`max-w-[88%] rounded-3xl rounded-tl-lg px-4 py-3.5 ${
          message.failed ? 'bg-red-50' : 'bg-white'
        }`}
        style={
          message.failed
            ? undefined
            : {
                shadowColor: '#171717',
                shadowOpacity: 0.05,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 3 },
                elevation: 1,
              }
        }
      >
        <SimpleMarkdown
          content={message.content}
          textStyle={{ fontSize: 15, lineHeight: 22, color: message.failed ? '#b91c1c' : '#171717' }}
        />
      </View>

      <View className="mt-1.5 ml-1 flex-row items-center gap-3">
        <Text className="text-[11px] text-neutral-400">{formatTimestamp(message.createdAt)}</Text>
        {!message.failed && (
          <Pressable onPress={handleCopy} hitSlop={8} className="flex-row items-center gap-1">
            {copied ? <Check size={12} color="#16a34a" /> : <Copy size={12} color="#a3a3a3" />}
            <Text className={`text-[11px] ${copied ? 'text-green-600' : 'text-neutral-400'}`}>
              {copied ? 'Copied' : 'Copy'}
            </Text>
          </Pressable>
        )}
        {(canRegenerate || message.failed) && onRegenerate && (
          <Pressable onPress={onRegenerate} hitSlop={8} className="flex-row items-center gap-1">
            <RotateCcw size={12} color="#a3a3a3" />
            <Text className="text-[11px] text-neutral-400">
              {message.failed ? 'Retry' : 'Regenerate'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
});
