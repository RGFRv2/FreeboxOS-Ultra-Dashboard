export type TooltipPosition = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipTriggerRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface TooltipBoxSize {
  width: number;
  height: number;
}

export interface TooltipCoords {
  top: number;
  left: number;
  resolvedPosition: TooltipPosition;
}

export function computeTooltipCoords(
  triggerRect: TooltipTriggerRect,
  tooltipRect: TooltipBoxSize,
  viewport: TooltipBoxSize,
  position: TooltipPosition = 'top',
  margin = 8
): TooltipCoords {
  let top = 0;
  let left = 0;
  let resolvedPosition: TooltipPosition = position;

  switch (position) {
    case 'top':
      top = triggerRect.top - tooltipRect.height - margin;
      left = triggerRect.left + (triggerRect.width - tooltipRect.width) / 2;
      if (top < margin && viewport.height - triggerRect.bottom > triggerRect.top) {
        resolvedPosition = 'bottom';
        top = triggerRect.bottom + margin;
      }
      break;
    case 'bottom':
      top = triggerRect.bottom + margin;
      left = triggerRect.left + (triggerRect.width - tooltipRect.width) / 2;
      break;
    case 'left':
      top = triggerRect.top + (triggerRect.height - tooltipRect.height) / 2;
      left = triggerRect.left - tooltipRect.width - margin;
      break;
    case 'right':
      top = triggerRect.top + (triggerRect.height - tooltipRect.height) / 2;
      left = triggerRect.right + margin;
      break;
  }

  const maxTop = Math.max(margin, viewport.height - tooltipRect.height - margin);
  const maxLeft = Math.max(margin, viewport.width - tooltipRect.width - margin);

  return {
    top: Math.max(margin, Math.min(top, maxTop)),
    left: Math.max(margin, Math.min(left, maxLeft)),
    resolvedPosition,
  };
}
