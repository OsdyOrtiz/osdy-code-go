import { language } from '../../strings';

const copy = {
  es: { label: (name: string) => `Pal del escritorio: ${name}` },
  en: { label: (name: string) => `Desktop Pal: ${name}` },
};

export const palCopy = () => copy[language];
