import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { AlertOctagon, AlertTriangle, Info, Lightbulb } from 'lucide-react';
import type { CalloutVariant } from './CalloutNode';

const VARIANT_META: Record<
  CalloutVariant,
  {
    label: string;
    borderClass: string;
    bgClass: string;
    iconClass: string;
    Icon: typeof Info;
  }
> = {
  info: {
    label: 'Note',
    borderClass: 'border-prism-indigo/60',
    bgClass: 'bg-prism-indigo/10',
    iconClass: 'text-prism-cyan',
    Icon: Info,
  },
  warning: {
    label: 'Warning',
    borderClass: 'border-amber-500/60',
    bgClass: 'bg-amber-500/10',
    iconClass: 'text-amber-400',
    Icon: AlertTriangle,
  },
  tip: {
    label: 'Tip',
    borderClass: 'border-emerald-500/60',
    bgClass: 'bg-emerald-500/10',
    iconClass: 'text-emerald-400',
    Icon: Lightbulb,
  },
  danger: {
    label: 'Caution',
    borderClass: 'border-rose-500/60',
    bgClass: 'bg-rose-500/10',
    iconClass: 'text-rose-400',
    Icon: AlertOctagon,
  },
};

const VARIANTS: CalloutVariant[] = ['info', 'warning', 'tip', 'danger'];

export function CalloutNodeView({ node, updateAttributes }: NodeViewProps) {
  const rawVariant = String(node.attrs.variant ?? 'info');
  const variant: CalloutVariant =
    rawVariant === 'warning' || rawVariant === 'tip' || rawVariant === 'danger'
      ? rawVariant
      : 'info';
  const meta = VARIANT_META[variant];
  const Icon = meta.Icon;

  return (
    <NodeViewWrapper
      data-type="callout"
      data-callout-variant={variant}
      data-testid="callout-node"
      className={`my-3 rounded-xl border-l-4 border ${meta.borderClass} ${meta.bgClass} p-3`}
    >
      <div
        contentEditable={false}
        className="mb-1.5 flex items-center justify-between gap-2 select-none"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Icon size={15} strokeWidth={1.5} className={meta.iconClass} />
          <span>{meta.label}</span>
        </div>
        <div className="flex items-center gap-1">
          {VARIANTS.map((item) => (
            <button
              key={item}
              type="button"
              data-testid={`callout-variant-${item}`}
              onClick={() => updateAttributes({ variant: item })}
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium capitalize transition-colors ${
                variant === item
                  ? 'bg-elevated text-ink border border-strong'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <NodeViewContent className="min-w-0 text-sm text-ink [&>p:first-child]:mt-0 [&>p:last-child]:mb-0" />
    </NodeViewWrapper>
  );
}
