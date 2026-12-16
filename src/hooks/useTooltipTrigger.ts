import { useEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';

// Mouse hover and a persistent tap share the same popup. Suppress synthetic
// mouse events after touch and close on outside taps or scrolling.
export function useTooltipTrigger<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  const touch = useRef(false);
  useEffect(() => {
    if (!visible) return;
    const dismiss = () => setVisible(false);
    const outside = (e: Event) => { if (!ref.current?.contains(e.target as Node)) dismiss(); };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [visible]);

  const trigger = {
    ref, role: 'button', tabIndex: 0, 'aria-expanded': visible,
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === 'mouse') setVisible(true); },
    onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse') setVisible(false); },
    onPointerDown: (e: PointerEvent) => { touch.current = e.pointerType !== 'mouse'; },
    onClick: () => { if (touch.current) setVisible(value => !value); },
    onBlur: () => setVisible(false),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setVisible(value => !value);
      }
    },
  };
  return { visible, trigger };
}
