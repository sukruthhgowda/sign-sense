import { cn } from '@/lib/utils';

export function VoiceWave({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('voice-wave', className)}>
    {Array.from({ length: 9 }, (_, i) => <span key={i} />)}
  </span>;
}