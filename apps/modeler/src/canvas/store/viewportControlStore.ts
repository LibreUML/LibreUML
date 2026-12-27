/**
 * viewportControlStore — bridges KonvaCanvas viewport controls to menubar.
 *
 * KonvaCanvas registers its zoom/fit callbacks here on mount.
 * ViewMenu and useEditorControls read from here to trigger viewport changes
 * without needing direct component communication.
 */

import { create } from 'zustand';

interface ViewportControls {
  zoomIn: () => void;
  zoomOut: () => void;
  fitView: () => void;
  panTo: (worldCx: number, worldCy: number) => void;
}

interface ViewportControlStore extends ViewportControls {
  /** The diagram to show whole as soon as it is drawn: one that just arrived. */
  fileToFit: string | null;
  fitWhenDrawn: (fileId: string | null) => void;
  register: (controls: ViewportControls) => void;
}

const noop = () => {};

export const useViewportControlStore = create<ViewportControlStore>((set) => ({
  zoomIn: noop,
  zoomOut: noop,
  fitView: noop,
  panTo: noop,
  fileToFit: null,
  fitWhenDrawn: (fileToFit) => set({ fileToFit }),
  register: (controls) => set(controls),
}));
