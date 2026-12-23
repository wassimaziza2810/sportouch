import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../lib/device';

// Scroll reveal wrapper: fades and lifts content into view once.
// Uses a small IntersectionObserver + CSS transition (no animation library on the home page).
export default function Reveal({ children, delay = 0, className = '' }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(() => prefersReducedMotion());
  const [skip, setSkip] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (skip) return undefined;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -40px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [skip]);

  // Re-check on mount in case the media query changed after the first render.
  useEffect(() => {
    if (prefersReducedMotion()) {
      setSkip(true);
      setVisible(true);
    }
  }, []);

  return (
    <div
      ref={ref}
      className={`${skip ? '' : 'reveal'} ${visible ? 'is-visible' : ''} ${className}`.trim()}
      style={skip || delay === 0 ? undefined : { transitionDelay: `${delay}s` }}
    >
      {children}
    </div>
  );
}
