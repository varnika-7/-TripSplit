const DEFAULT_ACCENT = '#343F2E';
const PAPER = '#FFFDF6';
const INK = '#000000';
const MINIMUM_CONTRAST = 4.5;

// Convert sRGB to relative luminance before comparing the WCAG contrast ratio.
function luminance(hex: string) {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

const paperLuminance = luminance(PAPER);

export function avatarColors(accent: string) {
  const backgroundColor = /^#[\da-f]{6}$/i.test(accent) ? accent : DEFAULT_ACCENT;
  const paperContrast = (paperLuminance + 0.05) / (luminance(backgroundColor) + 0.05);
  return { backgroundColor, color: paperContrast >= MINIMUM_CONTRAST ? PAPER : INK };
}
