import { language } from '../strings';

const copy = {
  es: { goTo: (n: number, excerpt: string) => `Ir al mensaje ${n}: ${excerpt}` },
  en: { goTo: (n: number, excerpt: string) => `Go to message ${n}: ${excerpt}` },
};

const excerptWords = 6;

// Spoken label for the rail mark of the n-th (1-based) user message: its first words.
export function promptMarkLabel(n: number, text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const excerpt = words.slice(0, excerptWords).join(' ') + (words.length > excerptWords ? '…' : '');
  return copy[language].goTo(n, excerpt);
}
