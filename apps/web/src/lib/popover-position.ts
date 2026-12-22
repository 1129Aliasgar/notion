export interface PopoverTriggerRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface PopoverViewport {
  width: number;
  height: number;
}

export interface PopoverMenuSize {
  preferredWidth: number;
  naturalHeight: number;
}

export interface PopoverPositionInput {
  trigger: PopoverTriggerRect;
  viewport: PopoverViewport;
  menu: PopoverMenuSize;
  /** Preferred horizontal alignment relative to the trigger. */
  align?: 'start' | 'end';
  /** Minimum space kept between the menu and the viewport edges. */
  margin?: number;
  /** Space between the trigger and the menu. */
  gap?: number;
}

export interface PopoverPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Computes a fixed-position popover placement that always stays inside the
 * visible viewport. It opens below the trigger when there is room (or when
 * below has more space than above), otherwise above, and caps the height so
 * the menu can scroll internally instead of growing the page.
 */
export function computePopoverPosition({
  trigger,
  viewport,
  menu,
  align = 'start',
  margin = 8,
  gap = 8,
}: PopoverPositionInput): PopoverPosition {
  const viewportWidth = Math.max(1, viewport.width);
  const viewportHeight = Math.max(1, viewport.height);
  const maxAvailableWidth = Math.max(1, viewportWidth - margin * 2);
  const width = Math.min(Math.max(1, menu.preferredWidth), maxAvailableWidth);
  const naturalHeight = Math.max(1, menu.naturalHeight);
  const viewportMaxHeight = Math.max(1, viewportHeight - margin * 2);

  const spaceBelow = viewportHeight - margin - trigger.bottom - gap;
  const spaceAbove = trigger.top - gap - margin;
  const fitsBelow = spaceBelow >= Math.min(naturalHeight, viewportMaxHeight);
  const placement: 'top' | 'bottom' =
    fitsBelow || spaceBelow >= spaceAbove ? 'bottom' : 'top';

  const availableHeight = placement === 'bottom' ? spaceBelow : spaceAbove;
  const maxHeight = Math.max(1, Math.min(availableHeight, viewportMaxHeight));
  const renderedHeight = Math.min(naturalHeight, maxHeight);

  const desiredTop =
    placement === 'bottom' ? trigger.bottom + gap : trigger.top - gap - renderedHeight;
  const top = clamp(desiredTop, margin, viewportHeight - margin - renderedHeight);

  let left = align === 'end' ? trigger.right - width : trigger.left;
  if (align === 'start' && left + width > viewportWidth - margin) {
    left = trigger.right - width;
  }
  left = clamp(left, margin, viewportWidth - margin - width);

  return { top, left, width, maxHeight, placement };
}
