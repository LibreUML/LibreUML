/**
 * usePerformanceMonitor — FPS tracking and render timing (MAG-01.13)
 *
 * Tracks frames-per-second via requestAnimationFrame.
 * Enable/disable with the returned start/stop functions.
 * FPS is logged to console and returned as reactive state.
 */

import { useState, useEffect, useCallback } from 'react';

export interface PerformanceStats {
  fps: number;
  frameTime: number; // ms per frame
}

export function usePerformanceMonitor(enabled = false) {
  const [stats, setStats] = useState<PerformanceStats>({ fps: 0, frameTime: 0 });
  const [isRunning, setIsRunning] = useState(enabled);
  useEffect(() => {
    if (!isRunning) return;
    let since = 0;
    let frames = 0;
    let request = 0;

    const loop = (now: number) => {
      if (since === 0) since = now;
      frames += 1;
      const elapsed = now - since;
      if (elapsed >= 1000) {
        const fps = Math.round((frames * 1000) / elapsed);
        const frameTime = elapsed / frames;
        setStats({ fps, frameTime: Math.round(frameTime * 100) / 100 });
        console.debug(`[PerfMonitor] FPS: ${fps} | Frame: ${frameTime.toFixed(2)}ms`);
        frames = 0;
        since = now;
      }
      request = requestAnimationFrame(loop);
    };

    request = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(request);
  }, [isRunning]);

  const start = useCallback(() => setIsRunning(true), []);
  const stop = useCallback(() => setIsRunning(false), []);

  return { stats, isRunning, start, stop };
}
