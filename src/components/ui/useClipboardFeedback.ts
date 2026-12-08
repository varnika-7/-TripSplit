import { useCallback, useEffect, useRef, useState } from 'react';

const FEEDBACK_DURATION_MS = 1800;

export function useClipboardFeedback(text: string) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number>();
  const generation = useRef(0);
  const cancel = useCallback(() => {
    ++generation.current;
    window.clearTimeout(timer.current);
  }, []);
  useEffect(() => cancel, [cancel]);

  async function copy() {
    cancel();
    const attempt = generation.current;
    try {
      await navigator.clipboard.writeText(text);
      if (attempt !== generation.current) return;
      setStatus('copied');
      timer.current = window.setTimeout(() => setStatus('idle'), FEEDBACK_DURATION_MS);
    } catch {
      if (attempt === generation.current) setStatus('failed');
    }
  }

  return { status, copy };
}
