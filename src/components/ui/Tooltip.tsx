import { useTooltipTrigger } from '../../hooks/useTooltipTrigger';
import React, { useState, useRef, useLayoutEffect } from 'react';
import { computeTooltipCoords, type TooltipPosition } from '../../utils/tooltipPosition';

interface TooltipProps {
  content: string;
  children: React.ReactNode;
  position?: TooltipPosition;
  className?: string;
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  position: propPosition,
  className = '',
}) => {
  const position: TooltipPosition = propPosition ?? 'top';
  const { visible: isVisible, trigger } = useTooltipTrigger<HTMLSpanElement>();
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    resolvedPosition: TooltipPosition;
  }>({ top: 0, left: 0, resolvedPosition: position });
  const triggerRef = trigger.ref;
  const tooltipRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (isVisible && triggerRef.current && tooltipRef.current) {
      const triggerRect = triggerRef.current.getBoundingClientRect();
      const tooltipRect = tooltipRef.current.getBoundingClientRect();

      setCoords(
        computeTooltipCoords(
          triggerRect,
          tooltipRect,
          { width: window.innerWidth, height: window.innerHeight },
          position
        )
      );
    }
  }, [isVisible, position, content]);

  const arrowClasses = {
    top: 'bottom-[-4px] left-1/2 -translate-x-1/2 border-l-transparent border-r-transparent border-b-transparent border-t-gray-800',
    bottom: 'top-[-4px] left-1/2 -translate-x-1/2 border-l-transparent border-r-transparent border-t-transparent border-b-gray-800',
    left: 'right-[-4px] top-1/2 -translate-y-1/2 border-t-transparent border-b-transparent border-r-transparent border-l-gray-800',
    right: 'left-[-4px] top-1/2 -translate-y-1/2 border-t-transparent border-b-transparent border-l-transparent border-r-gray-800',
  };

  return (
    <>
      <span
        {...trigger}
        aria-label={content}
        className={['inline-flex max-md:p-2 max-md:-m-2', className].filter(Boolean).join(' ')}
      >
        {children}
      </span>
      {isVisible && (
        <div
          ref={tooltipRef}
          role="tooltip"
          className="fixed z-50 px-2 py-1 text-xs text-white bg-gray-800 border border-gray-700 rounded shadow-lg max-w-[90vw] w-max break-words pointer-events-none"
          style={{ top: coords.top, left: coords.left }}
        >
          {content}
          <span
            className={`absolute w-0 h-0 border-4 ${arrowClasses[coords.resolvedPosition]}`}
          />
        </div>
      )}
    </>
  );
};