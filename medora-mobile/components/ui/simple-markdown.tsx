import { Fragment } from 'react';
import { Text, View, type TextStyle } from 'react-native';

/**
 * A deliberately small markdown renderer covering exactly what Ask
 * Medora's concise, plain-prose answers actually use — bold text,
 * bullet/numbered lists, and (rarely, but per spec) fenced code
 * blocks — rather than pulling in a full markdown-rendering
 * dependency for a handful of formatting patterns. Not a general-
 * purpose markdown engine; it doesn't need to be one here.
 */

function renderInline(text: string, baseStyle: TextStyle, keyPrefix: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={`${keyPrefix}-${i}`} style={[baseStyle, { fontWeight: '700' }]}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return (
      <Text key={`${keyPrefix}-${i}`} style={baseStyle}>
        {part}
      </Text>
    );
  });
}

export function SimpleMarkdown({ content, textStyle }: { content: string; textStyle: TextStyle }) {
  const blocks = content.split(/\n{2,}/);

  return (
    <View>
      {blocks.map((block, blockIndex) => {
        const trimmed = block.trim();

        if (trimmed.startsWith('```')) {
          const code = trimmed.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '');
          return (
            <View
              key={blockIndex}
              className="my-1.5 rounded-xl bg-neutral-100 px-3 py-2.5"
            >
              <Text style={{ fontFamily: 'monospace', fontSize: 13, color: '#171717' }}>{code}</Text>
            </View>
          );
        }

        const lines = trimmed.split('\n');
        const isList = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));

        if (isList) {
          return (
            <View key={blockIndex} className="my-1 gap-1.5">
              {lines.map((line, lineIndex) => {
                const match = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
                const itemText = match ? match[1] : line;
                return (
                  <View key={lineIndex} className="flex-row items-start gap-2">
                    <Text style={[textStyle, { lineHeight: 21 }]}>•</Text>
                    <Text style={{ flex: 1 }}>
                      {renderInline(itemText, textStyle, `${blockIndex}-${lineIndex}`)}
                    </Text>
                  </View>
                );
              })}
            </View>
          );
        }

        return (
          <Text key={blockIndex} style={[textStyle, blockIndex > 0 ? { marginTop: 8 } : null]}>
            {lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 ? '\n' : null}
                {renderInline(line, textStyle, `${blockIndex}-${lineIndex}`)}
              </Fragment>
            ))}
          </Text>
        );
      })}
    </View>
  );
}
