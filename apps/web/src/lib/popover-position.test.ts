import { describe, expect, it } from 'vitest';
import { computePopoverPosition } from './popover-position';

describe('computePopoverPosition', () => {
  it('opens below a top-right header trigger and keeps it inside the viewport', () => {
    const position = computePopoverPosition({
      trigger: { top: 18, bottom: 44, left: 1370, right: 1402 },
      viewport: { width: 1440, height: 900 },
      menu: { preferredWidth: 256, naturalHeight: 230 },
      align: 'end',
    });

    expect(position.placement).toBe('bottom');
    expect(position.top).toBe(52);
    expect(position.left).toBe(1402 - 256);
    expect(position.left + position.width).toBeLessThanOrEqual(1440 - 8);
    expect(position.top + 230).toBeLessThanOrEqual(900 - 8);
  });

  it('opens above a bottom sidebar trigger when there is not enough room below', () => {
    const position = computePopoverPosition({
      trigger: { top: 836, bottom: 884, left: 10, right: 250 },
      viewport: { width: 1024, height: 900 },
      menu: { preferredWidth: 256, naturalHeight: 230 },
      align: 'start',
    });

    expect(position.placement).toBe('top');
    expect(position.top).toBe(836 - 8 - 230);
    expect(position.top).toBeGreaterThanOrEqual(8);
    expect(position.top + 230).toBeLessThanOrEqual(836 - 8);
    expect(position.left).toBe(10);
  });

  it('caps the height and allows internal scrolling in a short viewport', () => {
    const position = computePopoverPosition({
      trigger: { top: 150, bottom: 192, left: 8, right: 250 },
      viewport: { width: 1024, height: 200 },
      menu: { preferredWidth: 256, naturalHeight: 230 },
      align: 'start',
    });

    expect(position.placement).toBe('top');
    expect(position.maxHeight).toBeLessThan(230);
    expect(position.maxHeight).toBeGreaterThan(0);
    expect(position.top).toBeGreaterThanOrEqual(8);
    expect(position.top + position.maxHeight).toBeLessThanOrEqual(150 - 8 + 1);
    expect(position.top + position.maxHeight).toBeLessThanOrEqual(200 - 8);
  });

  it('shrinks and clamps the menu on a narrow mobile viewport', () => {
    const position = computePopoverPosition({
      trigger: { top: 8, bottom: 40, left: 190, right: 232 },
      viewport: { width: 240, height: 640 },
      menu: { preferredWidth: 256, naturalHeight: 230 },
      align: 'end',
    });

    expect(position.width).toBe(224);
    expect(position.left).toBe(8);
    expect(position.left + position.width).toBeLessThanOrEqual(240 - 8);
    expect(position.placement).toBe('bottom');
  });

  it('shifts a start-aligned menu away from the right edge', () => {
    const position = computePopoverPosition({
      trigger: { top: 100, bottom: 130, left: 900, right: 940 },
      viewport: { width: 1000, height: 700 },
      menu: { preferredWidth: 256, naturalHeight: 200 },
      align: 'start',
    });

    expect(position.left).toBe(940 - 256);
    expect(position.left + position.width).toBeLessThanOrEqual(1000 - 8);
  });

  it('never returns negative coordinates when the trigger is partly off-screen', () => {
    const position = computePopoverPosition({
      trigger: { top: -20, bottom: 10, left: -40, right: 60 },
      viewport: { width: 800, height: 600 },
      menu: { preferredWidth: 256, naturalHeight: 240 },
      align: 'start',
    });

    expect(position.top).toBeGreaterThanOrEqual(8);
    expect(position.left).toBeGreaterThanOrEqual(8);
    expect(position.maxHeight).toBeGreaterThan(0);
  });
});
