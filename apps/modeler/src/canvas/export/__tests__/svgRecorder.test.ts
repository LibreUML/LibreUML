import { describe, it, expect } from 'vitest';
import { SvgRecordingContext, RecordingSurface, parseFont, RecordedGradient } from '../svgRecorder';

function ctx(): SvgRecordingContext {
  return new SvgRecordingContext();
}

describe('SvgRecordingContext — paths', () => {
  it('writes a filled rectangle as one path', () => {
    const c = ctx();
    c.fillStyle = '#ff0000';
    c.beginPath();
    c.rect(10, 20, 30, 40);
    c.fill();
    const body = c.toBody();
    expect(body).toContain('fill="#ff0000"');
    expect(body).toContain('M10 20L40 20L40 60L10 60Z');
  });

  it('merges the fill and the stroke of the same path into one element', () => {
    const c = ctx();
    c.fillStyle = '#fff';
    c.strokeStyle = '#000';
    c.lineWidth = 2;
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    c.stroke();
    const body = c.toBody();
    expect(body.match(/<path /g)).toHaveLength(1);
    expect(body).toContain('fill="#fff"');
    expect(body).toContain('stroke="#000"');
    expect(body).toContain('stroke-width="2"');
  });

  it('does not merge when the path changed in between', () => {
    const c = ctx();
    c.fillStyle = '#fff';
    c.strokeStyle = '#000';
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    c.beginPath();
    c.rect(0, 0, 20, 20);
    c.stroke();
    expect(c.toBody().match(/<path /g)).toHaveLength(2);
  });

  it('skips a transparent fill instead of painting a black shape', () => {
    const c = ctx();
    c.fillStyle = 'transparent';
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    expect(c.toBody()).toBe('');
  });

  it('draws a full circle with two arcs', () => {
    const c = ctx();
    c.fillStyle = '#000';
    c.beginPath();
    c.arc(50, 50, 10, 0, Math.PI * 2);
    c.fill();
    expect(c.toBody().match(/A10 10/g)).toHaveLength(2);
  });

  it('uses the sweep flag that matches the arc direction', () => {
    const cw = ctx();
    cw.beginPath();
    cw.arc(0, 0, 10, 0, Math.PI / 2, false);
    cw.fill();
    const ccw = ctx();
    ccw.beginPath();
    ccw.arc(0, 0, 10, 0, Math.PI / 2, true);
    ccw.fill();
    expect(cw.toBody()).toMatch(/A10 10 0 0 1 /);
    // Counter-clockwise from 0 to π/2 is the long way round (3π/2).
    expect(ccw.toBody()).toMatch(/A10 10 0 1 0 /);
  });

  it('turns arcTo into a line plus an arc between the tangent points', () => {
    const c = ctx();
    c.beginPath();
    c.moveTo(0, 0);
    c.arcTo(10, 0, 10, 10, 5);
    c.fill();
    const body = c.toBody();
    expect(body).toContain('M0 0');
    expect(body).toContain('L5 0');
    expect(body).toMatch(/A5 5 0 0 1 10 5/);
  });

  it('falls back to a straight line when arcTo has no corner', () => {
    const c = ctx();
    c.beginPath();
    c.moveTo(0, 0);
    c.arcTo(10, 0, 20, 0, 5);
    c.fill();
    expect(c.toBody()).toContain('L10 0');
  });
});

describe('SvgRecordingContext — state', () => {
  it('applies the transform to the element, not to the coordinates', () => {
    const c = ctx();
    c.save();
    c.translate(100, 50);
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    c.restore();
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    const body = c.toBody();
    expect(body).toContain('transform="matrix(1 0 0 1 100 50)"');
    // After restore, the second path is back at the identity.
    expect(body.split('\n')[1]).not.toContain('transform');
  });

  it('composes transforms in canvas order', () => {
    const c = ctx();
    c.translate(10, 0);
    c.scale(2, 2);
    c.beginPath();
    c.rect(0, 0, 1, 1);
    c.fill();
    expect(c.toBody()).toContain('matrix(2 0 0 2 10 0)');
  });

  it('restores paint state', () => {
    const c = ctx();
    c.fillStyle = '#111';
    c.save();
    c.fillStyle = '#222';
    c.restore();
    expect(c.fillStyle).toBe('#111');
  });

  it('writes dashes and opacity', () => {
    const c = ctx();
    c.strokeStyle = '#000';
    c.lineWidth = 1;
    c.setLineDash([6, 4]);
    c.globalAlpha = 0.5;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(10, 0);
    c.stroke();
    const body = c.toBody();
    expect(body).toContain('stroke-dasharray="6 4"');
    expect(body).toContain('opacity="0.5"');
  });

  it('groups what is drawn under a clip and leaves the rest outside it', () => {
    const c = ctx();
    c.fillStyle = '#000';
    c.save();
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.clip();
    c.beginPath();
    c.rect(5, 5, 20, 20);
    c.fill();
    c.restore();
    c.beginPath();
    c.rect(50, 50, 5, 5);
    c.fill();
    const body = c.toBody();
    expect(c.toDefs()).toContain('<clipPath');
    expect(body).toMatch(/<g clip-path="url\(#c\d+\)">\s*<path[^>]*\/>\s*<\/g>\s*<path/);
  });

  it('keeps a drop shadow as a filter shared by fill and stroke', () => {
    const c = ctx();
    c.fillStyle = '#fff';
    c.strokeStyle = '#000';
    c.shadowColor = 'rgba(0,0,0,0.3)';
    c.shadowBlur = 6;
    c.shadowOffsetY = 2;
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    c.stroke();
    expect(c.toBody().match(/filter="/g)).toHaveLength(1);
    expect(c.toDefs()).toContain('feDropShadow');
  });
});

describe('SvgRecordingContext — text', () => {
  it('writes text with its font, anchor and baseline', () => {
    const c = ctx();
    c.fillStyle = '#123456';
    c.font = 'italic bold 14px Inter, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Hola <&>', 5, 6);
    const body = c.toBody();
    expect(body).toContain('font-family="Inter, sans-serif"');
    expect(body).toContain('font-size="14"');
    expect(body).toContain('font-weight="bold"');
    expect(body).toContain('font-style="italic"');
    expect(body).toContain('text-anchor="middle"');
    expect(body).toContain('dominant-baseline="central"');
    expect(body).toContain('>Hola &lt;&amp;&gt;</text>');
  });

  it('parses a font string', () => {
    expect(parseFont('normal normal 12px Arial')).toEqual({
      family: 'Arial', size: 12, weight: 'normal', style: 'normal',
    });
  });
});

describe('SvgRecordingContext — content box', () => {
  it('reports the painted area including the stroke', () => {
    const c = ctx();
    c.strokeStyle = '#000';
    c.lineWidth = 4;
    c.beginPath();
    c.rect(10, 10, 20, 20);
    c.stroke();
    expect(c.contentBox).toEqual({ x: 8, y: 8, width: 24, height: 24 });
  });

  it('maps the box through the transform', () => {
    const c = ctx();
    c.fillStyle = '#000';
    c.translate(100, 100);
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    expect(c.contentBox).toEqual({ x: 100, y: 100, width: 10, height: 10 });
  });

  it('is null when nothing was painted', () => {
    expect(ctx().contentBox).toBeNull();
  });
});

describe('SvgRecordingContext — what it cannot express', () => {
  it('counts images instead of dropping them silently', () => {
    const c = ctx();
    c.drawImage();
    c.drawImage();
    expect(c.unsupported.get('drawImage')).toBe(2);
  });

  it('writes a linear gradient into defs', () => {
    const c = ctx();
    const g = c.createLinearGradient(0, 0, 10, 0);
    expect(g).toBeInstanceOf(RecordedGradient);
    g.addColorStop(0, '#000');
    g.addColorStop(1, '#fff');
    c.fillStyle = g;
    c.beginPath();
    c.rect(0, 0, 10, 10);
    c.fill();
    expect(c.toDefs()).toContain('<linearGradient');
    expect(c.toBody()).toMatch(/fill="url\(#g\d+\)"/);
  });
});

describe('RecordingSurface — Konva\'s buffer canvas', () => {
  it('blits a recorded shape as a group that carries the opacity and shadow of the blit', () => {
    const buffer = new RecordingSurface('b_');
    const b = buffer.getContext();
    b.fillStyle = '#f00';
    b.beginPath();
    b.rect(0, 0, 10, 10);
    b.fill();

    const main = ctx();
    main.globalAlpha = 0.4;
    main.shadowColor = 'rgba(0,0,0,0.5)';
    main.shadowBlur = 4;
    main.shadowOffsetY = 1;
    main.drawImage(buffer, 0, 0);

    const body = main.toBody();
    expect(body).toMatch(/^<g opacity="0.4" filter="url\(#s\d+\)">\n<path /);
    expect(main.unsupported.size).toBe(0);
    expect(main.contentBox).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });

  it('is empty again once blitted, ready for the next shape', () => {
    const buffer = new RecordingSurface('b_');
    buffer.getContext().beginPath();
    buffer.getContext().rect(0, 0, 5, 5);
    buffer.getContext().fill();
    const main = ctx();
    main.drawImage(buffer, 0, 0);
    main.drawImage(buffer, 0, 0);
    expect(main.toBody().match(/<g[ >]/g)).toHaveLength(1);
  });

  it('wipes the recording when resized, as a canvas does', () => {
    const surface = new RecordingSurface('');
    const c = surface.getContext();
    c.translate(5, 5);
    c.beginPath();
    c.rect(0, 0, 5, 5);
    c.fill();
    surface.width = 100;
    expect(c.toBody()).toBe('');
    c.beginPath();
    c.rect(0, 0, 1, 1);
    c.fill();
    expect(c.toBody()).not.toContain('transform');
  });

  it('still refuses what is truly a bitmap', () => {
    const c = ctx();
    c.drawImage({} as never);
    expect(c.unsupported.get('drawImage')).toBe(1);
  });
});
