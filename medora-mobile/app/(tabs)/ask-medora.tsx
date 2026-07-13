import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  type NativeSyntheticEvent,
  type TextInputContentSizeChangeEventData,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Sparkles, Send, RotateCcw, ShieldCheck } from 'lucide-react-native';

import { useAssistantStore, type AssistantMessage } from '@/lib/stores/assistant-store';
import { buildAssistantContext } from '@/lib/assistant/buildAssistantContext';
import { ChatBubble, TypingIndicator, SuggestionCard } from '@/components/ui';

const SUGGESTIONS = [
  { emoji: '💊', label: 'What is Augmentin used for?' },
  { emoji: '🕒', label: 'Why do I take Pantocid before breakfast?' },
  { emoji: '⚠️', label: 'Explain my interaction warnings.' },
  { emoji: '📅', label: 'Why was this schedule generated?' },
  { emoji: '💡', label: 'What should I do if I miss a dose?' },
];

const DISCLAIMER =
  'Medora explains your medicines and reminders simply. It does not replace advice from your doctor or pharmacist.';

const MIN_INPUT_HEIGHT = 40;
const MAX_INPUT_HEIGHT = 120;

export default function AskMedoraScreen() {
  const { messages, isSending, hydrate, sendMessage, regenerateLastResponse, clearConversation } =
    useAssistantStore();
  const [input, setInput] = useState('');
  const [inputHeight, setInputHeight] = useState(MIN_INPUT_HEIGHT);
  const listRef = useRef<FlatList<AssistantMessage>>(null);

  useEffect(() => {
    hydrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }, []);

  useEffect(() => {
    if (messages.length > 0) scrollToEnd();
  }, [messages.length, isSending, scrollToEnd]);

  // "Learn More" buttons elsewhere in the app queue a question here via
  // pendingFirstMessage, then navigate to this tab — sent automatically
  // the moment the screen gains focus, so tapping "Learn More" feels
  // like a single, immediate action rather than "navigate, then also
  // type/tap something."
  useFocusEffect(
    useCallback(() => {
      const pending = useAssistantStore.getState().pendingFirstMessage;
      if (pending) {
        useAssistantStore.getState().clearPendingFirstMessage();
        sendMessage(pending, buildAssistantContext());
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  function handleSend(text?: string) {
    const toSend = text ?? input;
    if (!toSend.trim() || isSending) return;
    setInput('');
    setInputHeight(MIN_INPUT_HEIGHT);
    sendMessage(toSend, buildAssistantContext());
  }

  function handleContentSizeChange(e: NativeSyntheticEvent<TextInputContentSizeChangeEventData>) {
    const next = Math.min(MAX_INPUT_HEIGHT, Math.max(MIN_INPUT_HEIGHT, e.nativeEvent.contentSize.height));
    setInputHeight(next);
  }

  const lastMessage = messages[messages.length - 1];
  const canRegenerateLast = lastMessage?.role === 'assistant' && !isSending;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <View className="flex-row items-center justify-between px-5 pb-3 pt-3">
          <View className="flex-row items-center gap-2.5">
            <View className="h-9 w-9 items-center justify-center rounded-full bg-ink">
              <Sparkles size={16} color="white" />
            </View>
            <Text className="text-[20px] font-bold tracking-tight text-neutral-900">Medora</Text>
          </View>
          {messages.length > 0 && (
            <Pressable
              onPress={() => clearConversation()}
              hitSlop={8}
              className="h-9 w-9 items-center justify-center rounded-full active:bg-neutral-200/60"
            >
              <RotateCcw size={17} color="#737373" />
            </Pressable>
          )}
        </View>

        <View className="mx-5 mb-3 flex-row items-start gap-2 rounded-2xl bg-neutral-100 px-3.5 py-2.5">
          <ShieldCheck size={14} color="#737373" style={{ marginTop: 1 }} />
          <Text className="flex-1 text-[12px] leading-[17px] text-neutral-500">{DISCLAIMER}</Text>
        </View>

        {messages.length === 0 ? (
          <View className="flex-1 px-5">
            <View className="mt-4 items-center">
              <Text className="text-center text-[26px] font-bold tracking-tight text-neutral-900">
                Medora
              </Text>
              <Text className="mt-2 max-w-[300px] text-center text-[15px] leading-6 text-neutral-500">
                I&apos;m here to help you understand your medicines, reminders and medication schedule simply.

                Ask me anything about the medicines in your prescription.
              </Text>
            </View>

            <View className="mt-7 gap-2.5">
              {SUGGESTIONS.map((s) => (
                <SuggestionCard key={s.label} emoji={s.emoji} label={s.label} onPress={() => handleSend(s.label)} />
              ))}
            </View>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            className="flex-1 px-5"
            contentContainerClassName="pb-4 pt-1"
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={({ item, index }) => (
              <ChatBubble
                message={item}
                canRegenerate={item.role === 'assistant' && index === messages.length - 1 && canRegenerateLast}
                onRegenerate={() => regenerateLastResponse(buildAssistantContext())}
              />
            )}
            ListFooterComponent={isSending ? <TypingIndicator /> : null}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={scrollToEnd}
          />
        )}

        <View className="flex-row items-end gap-2.5 border-t border-neutral-200/70 bg-canvas px-5 pb-3 pt-3">
          <View
            className="flex-1 justify-center rounded-3xl bg-white px-4"
            style={{ minHeight: 44 }}
          >
            <TextInput
              value={input}
              onChangeText={setInput}
              onContentSizeChange={handleContentSizeChange}
              placeholder="Ask about your medicines..."
              placeholderTextColor="#a3a3a3"
              multiline
              style={{ height: inputHeight, fontSize: 15, color: '#171717', paddingVertical: 10 }}
            />
          </View>
          <Pressable
            onPress={() => handleSend()}
            disabled={!input.trim() || isSending}
            className={`h-11 w-11 items-center justify-center rounded-full ${
              !input.trim() || isSending ? 'bg-neutral-300' : 'bg-ink active:bg-neutral-800'
            }`}
          >
            <Send size={17} color="white" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
