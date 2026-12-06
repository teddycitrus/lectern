'use client';
import { useEffect, useRef } from 'react';
import { registerWidgetFrame } from '@/lib/client/store';
import type { Scene } from '@/lib/types';
import { Scaled } from '../slide/SlideCanvas';

/** Generated HTML runs in a sandboxed iframe (no same-origin) at a logical 1280x720. */
export function InteractiveView({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const el = ref.current;
    const reg = () => registerWidgetFrame(el?.contentWindow ?? null);
    reg();
    el?.addEventListener('load', reg);
    return () => {
      el?.removeEventListener('load', reg);
      registerWidgetFrame(null);
    };
  }, [scene.id]);
  if (scene.content.type !== 'interactive') return null;
  return (
    <Scaled w={1280} h={720}>
      <iframe ref={ref} key={scene.id} title={scene.title} srcDoc={scene.content.html} sandbox="allow-scripts allow-forms allow-popups" className="h-[720px] w-[1280px] border-0 bg-white" />
    </Scaled>
  );
}
