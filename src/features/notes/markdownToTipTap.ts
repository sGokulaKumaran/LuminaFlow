/**
 * Converts Markdown (headings, bullets, checklists, bold, italic, inline code,
 * code blocks) returned by Qwen 3.5 0.8B into native TipTap ProseMirror JSON.
 */

interface TipTapInlineNode {
  type: 'text';
  text: string;
  marks?: Array<{ type: string }>;
}

function parseInlineMarks(text: string): TipTapInlineNode[] {
  const nodes: TipTapInlineNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push({
        type: 'text',
        text: token.slice(2, -2),
        marks: [{ type: 'bold' }],
      });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({
        type: 'text',
        text: token.slice(1, -1),
        marks: [{ type: 'italic' }],
      });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({
        type: 'text',
        text: token.slice(1, -1),
        marks: [{ type: 'code' }],
      });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: 'text', text: text.slice(lastIndex) });
  }
  return nodes.length > 0 ? nodes : [{ type: 'text', text }];
}

export function markdownToTipTapDoc(markdown: string): Record<string, unknown> {
  const lines = markdown.split(/\r?\n/);
  const content: Array<Record<string, unknown>> = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      content.push({
        type: 'codeBlock',
        content: [{ type: 'text', text: codeLines.join('\n') }],
      });
      continue;
    }

    // Headings
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (hMatch) {
      content.push({
        type: 'heading',
        attrs: { level: hMatch[1].length },
        content: parseInlineMarks(hMatch[2].trim()),
      });
      i++;
      continue;
    }

    // Task list (- [ ] / - [x])
    if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items: Array<Record<string, unknown>> = [];
      while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = /^\s*[-*]\s+\[([ xX])\]\s+(.+)$/.exec(lines[i]);
        if (m) {
          items.push({
            type: 'taskItem',
            attrs: { checked: m[1].toLowerCase() === 'x' },
            content: [
              {
                type: 'paragraph',
                content: parseInlineMarks(m[2].trim()),
              },
            ],
          });
        }
        i++;
      }
      content.push({ type: 'taskList', content: items });
      continue;
    }

    // Bullet list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: Array<Record<string, unknown>> = [];
      while (
        i < lines.length &&
        /^\s*[-*•]\s+/.test(lines[i]) &&
        !/^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])
      ) {
        items.push({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: parseInlineMarks(lines[i].replace(/^\s*[-*•]\s+/, '').trim()),
            },
          ],
        });
        i++;
      }
      content.push({ type: 'bulletList', content: items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: Array<Record<string, unknown>> = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: parseInlineMarks(lines[i].replace(/^\s*\d+\.\s+/, '').trim()),
            },
          ],
        });
        i++;
      }
      content.push({ type: 'orderedList', content: items });
      continue;
    }

    // Paragraph
    content.push({
      type: 'paragraph',
      content: parseInlineMarks(line.trim()),
    });
    i++;
  }

  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  };
}
