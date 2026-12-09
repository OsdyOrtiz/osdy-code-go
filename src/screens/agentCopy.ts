import { language } from '../strings';

const copy = {
  es: { promptHints: ['Negociemos con el compilador…', '¿Qué hacemos hoy?'] },
  en: { promptHints: ['Let’s negotiate with the compiler…', 'What shall we build today?'] },
};

export const agentCopy = () => copy[language];
