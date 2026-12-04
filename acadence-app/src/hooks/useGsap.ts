import { useEffect, useRef } from "react";
import gsap from "gsap";

interface UseGsapOptions {
  dependencies?: unknown[];
  enabled?: boolean;
}

export function useGsap<T extends HTMLElement = HTMLDivElement>(
  animation: (
    element: T,
    timeline: gsap.core.Timeline,
  ) => void,
  options: UseGsapOptions = {},
) {
  const elementRef = useRef<T>(null);

  const { dependencies = [], enabled = true } = options;

  useEffect(() => {
    const element = elementRef.current;

    if (!element || !enabled) {
      return;
    }

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (reduceMotion) {
      gsap.set(element, {
        clearProps: "all",
      });

      return;
    }

    const context = gsap.context(() => {
      const timeline = gsap.timeline();

      animation(element, timeline);
    }, element);

    return () => {
      context.revert();
    };
  }, [enabled, ...dependencies]);

  return elementRef;
}