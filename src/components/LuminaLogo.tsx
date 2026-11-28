import { useId } from 'react';
import { motion } from 'framer-motion';
import type { AiStatus } from '../lib/types';
import { cn } from '../lib/utils';

export interface LuminaLogoProps {
  state?: AiStatus | string;
  size?: number;
  showSquircle?: boolean;
  className?: string;
  'data-testid'?: string;
}

export function LuminaLogo({
  state = 'idle',
  size = 40,
  showSquircle = true,
  className,
  'data-testid': testId,
}: LuminaLogoProps) {
  const uid = useId().replace(/:/g, '');
  const safeState: AiStatus =
    state === 'thinking' || state === 'streaming' ? state : 'idle';

  const squircleFillId = `lumina-squircle-fill-${uid}`;
  const squircleRimId = `lumina-squircle-rim-${uid}`;
  const ribbonTopId = `lumina-ribbon-top-${uid}`;
  const ribbonBottomId = `lumina-ribbon-bottom-${uid}`;
  const ribbonBevelId = `lumina-ribbon-bevel-${uid}`;
  const sparkGlowId = `lumina-spark-glow-${uid}`;
  const sparkCoreId = `lumina-spark-core-${uid}`;

  const emblemAnimate =
    safeState === 'idle'
      ? { scale: [1, 1.03, 1], opacity: [0.9, 1, 0.9] }
      : { scale: 1, opacity: 1 };

  const emblemTransition =
    safeState === 'idle'
      ? { duration: 3.6, repeat: Infinity, ease: 'easeInOut' as const }
      : { duration: 0.25 };

  const ribbonsAnimate =
    safeState === 'thinking'
      ? { rotate: [0, 360] }
      : safeState === 'streaming'
        ? { rotate: [0, 360] }
        : { rotate: 0 };

  const ribbonsTransition =
    safeState === 'thinking'
      ? { duration: 2.4, repeat: Infinity, ease: 'linear' as const }
      : safeState === 'streaming'
        ? { duration: 8, repeat: Infinity, ease: 'linear' as const }
        : { duration: 0.35 };

  const sparkAnimate =
    safeState === 'streaming'
      ? { scale: [1, 1.24, 1], opacity: [0.85, 1, 0.85] }
      : safeState === 'thinking'
        ? { scale: [0.95, 1.06, 0.95], opacity: [0.88, 1, 0.88] }
        : { scale: 1, opacity: 1 };

  const sparkTransition =
    safeState === 'streaming'
      ? { duration: 0.85, repeat: Infinity, ease: 'easeInOut' as const }
      : safeState === 'thinking'
        ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' as const }
        : { duration: 0.25 };

  return (
    <motion.svg
      data-testid={testId ?? 'lumina-logo'}
      data-state={safeState}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      role="img"
      aria-label="LuminaFlow logo"
      className={cn('shrink-0 select-none overflow-visible', className)}
    >
      <defs>
        <radialGradient id={squircleFillId} cx="50%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#262629" />
          <stop offset="58%" stopColor="#1A1A1D" />
          <stop offset="100%" stopColor="#121214" />
        </radialGradient>

        <linearGradient id={squircleRimId} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#E2E8F0" stopOpacity="0.92" />
          <stop offset="22%" stopColor="#94A3B8" stopOpacity="0.55" />
          <stop offset="65%" stopColor="#475569" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#1E293B" stopOpacity="0.7" />
        </linearGradient>

        <linearGradient id={ribbonTopId} x1="18%" y1="62%" x2="82%" y2="20%">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="48%" stopColor="#E0F2FE" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>

        <linearGradient id={ribbonBottomId} x1="18%" y1="62%" x2="82%" y2="20%">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="52%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#E0F2FE" />
        </linearGradient>

        <linearGradient id={ribbonBevelId} x1="25%" y1="65%" x2="78%" y2="22%">
          <stop offset="0%" stopColor="#64748B" stopOpacity="0.45" />
          <stop offset="60%" stopColor="#CBD5E1" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.9" />
        </linearGradient>

        <radialGradient id={sparkGlowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.95" />
          <stop offset="42%" stopColor="#22D3EE" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#4F46E5" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={sparkCoreId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#E0F2FE" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </radialGradient>
      </defs>

      {showSquircle && (
        <rect
          x="4"
          y="4"
          width="92"
          height="92"
          rx="22"
          fill={`url(#${squircleFillId})`}
          stroke={`url(#${squircleRimId})`}
          strokeWidth="1.4"
        />
      )}

      <motion.g
        initial={{ scale: 1, opacity: 1 }}
        animate={emblemAnimate}
        transition={emblemTransition}
        style={{ transformOrigin: '50px 50px' }}
      >
        <motion.g
          data-testid="lumina-logo-ribbons"
          initial={{ rotate: 0 }}
          animate={ribbonsAnimate}
          transition={ribbonsTransition}
          style={{ transformOrigin: '50px 50px' }}
        >
          {/* Top sculpted orbital S-ribbon */}
          <path
            d="M 75 24.5 C 51 23 30 33 24.5 48 C 22 55 26 62 35.5 63.5 C 29 58 29.5 48.5 36.5 41.5 C 44.5 33.5 58 28.5 75 24.5 Z"
            fill={`url(#${ribbonTopId})`}
          />
          <path
            d="M 35.5 63.5 C 28 59.5 27.5 49 34.5 41 C 42.5 32 56.5 27.5 75 24.5 C 60 30 47.5 36.5 40.5 44.5 C 34 52 33.5 59.5 35.5 63.5 Z"
            fill={`url(#${ribbonBevelId})`}
          />

          {/* Bottom 180-degree symmetrical orbital S-ribbon */}
          <g transform="rotate(180 50 50)">
            <path
              d="M 75 24.5 C 51 23 30 33 24.5 48 C 22 55 26 62 35.5 63.5 C 29 58 29.5 48.5 36.5 41.5 C 44.5 33.5 58 28.5 75 24.5 Z"
              fill={`url(#${ribbonBottomId})`}
            />
            <path
              d="M 35.5 63.5 C 28 59.5 27.5 49 34.5 41 C 42.5 32 56.5 27.5 75 24.5 C 60 30 47.5 36.5 40.5 44.5 C 34 52 33.5 59.5 35.5 63.5 Z"
              fill={`url(#${ribbonBevelId})`}
              opacity="0.75"
            />
          </g>
        </motion.g>

        {/* Central glowing 4-point star spark */}
        <motion.g
          data-testid="lumina-logo-spark"
          initial={{ scale: 1, opacity: 1 }}
          animate={sparkAnimate}
          transition={sparkTransition}
          style={{ transformOrigin: '50px 50px' }}
        >
          <circle cx="50" cy="50" r="15" fill={`url(#${sparkGlowId})`} />
          <path
            d="M 50 37.5 Q 52 48 62.5 50 Q 52 52 50 62.5 Q 48 52 37.5 50 Q 48 48 50 37.5 Z"
            fill={`url(#${sparkCoreId})`}
          />
        </motion.g>
      </motion.g>
    </motion.svg>
  );
}
