import { language } from '../strings';

/**
 * The desktop composer's playful placeholders, verbatim (osdy-code-desktop
 * crates/core/src/composer_placeholder.rs and i18n/es/agent_session.rs). Each line ends in its animated dots.
 */
const en = [
  "Alright then. Let's cook…",
  'Cooking at terminal heat…',
  'Flipping the tortilla…',
  'Getting it just right…',
  'The coffee kicked in…',
  'Moving imaginary cables…',
  'Sorting out the mess…',
  'Looking for where the mess started…',
  'Negotiating with the compiler…',
  'Asking the code what it meant…',
  'Following the trail of a comma…',
  'Checking whether “it\'s a tiny change” was true…',
  "Yesterday's TODO says hi…",
  'Reading the comment that says “do not touch”…',
  'Untangling spaghetti, one noodle at a time…',
  'Calling on the patron saint of semicolons…',
  'This smells like an environment variable…',
  'Heads up, something fishy is going on here…',
  'The raccoon found a TODO from 2019…',
  'The raccoon snuck into the repo…',
  'The raccoon asked for another cup of coffee…',
  'Seasoning the code with a pinch of Git…',
  'Adding a little refried bean spread to the refactor…',
  'This started as a simple baleada…',
  'Giving that bug a good whack…',
  'Figuring out what “final fix FINAL” was supposed to mean…',
  'Opening the file nobody dares to open…',
  'Asking Git who did it. It was me…',
  'Reading the README before someone tells me to…',
  'Translating “it works on my machine”…',
  'Setting up a meeting between the code and the docs…',
  'The three-line function just lawyered up…',
  'Looking for the zero that passed itself off as an O…',
  'Taking the “just in case” bits out of the code…',
  'The legacy code just called me “kid”…',
  'Well then, there’s more history here than the ticket let on…',
] as const;

const es = [
  'Dale, pues. A cocinar…',
  'Cocinando a fuego de terminal…',
  'Dándole vuelta a la tortilla…',
  'Lo estoy dejando al punto…',
  'El café ya hizo efecto…',
  'Moviendo cables imaginarios…',
  'Acomodando el relajo…',
  'Buscando dónde se armó el relajo…',
  'Negociando con el compilador…',
  'Preguntándole al código qué quiso decir…',
  'Siguiendo el rastro de una coma…',
  'Viendo si «es un cambiecito» era cierto…',
  'El TODO de ayer mandó saludos…',
  'Leyendo el comentario que dice «no tocar»…',
  'Desenredando espagueti, un fideo a la vez…',
  'Invocando al santo del punto y coma…',
  'Esto huele a variable de entorno…',
  'Pilas, que aquí hay gato encerrado…',
  'El mapache encontró un TODO del 2019…',
  'El mapache se metió al repo…',
  'El mapache pidió otra taza de café…',
  'Sazonando el código con una pizca de Git…',
  'Poniéndole frijolitos al refactor…',
  'Esto empezó como una baleada sencilla…',
  'Dándole maceta al bug…',
  'Viendo qué quiso decir «arreglo final FINAL»…',
  'Abriendo el archivo que nadie se atreve a abrir…',
  'Preguntándole a Git quién fue. Fui yo…',
  'Leyendo el README antes de que me lo reclamen…',
  'Traduciendo «en mi máquina sí funciona»…',
  'Organizando una reunión entre el código y la documentación…',
  'La función de tres líneas acaba de pedir abogado…',
  'Buscando el cero que se hizo pasar por una O…',
  'Quitándole los «por si acaso» al código…',
  'El código heredado me acaba de decir «joven»…',
  'Vaya pues, aquí hay más historia de la que decía el ticket…',
] as const;

export const placeholderCount = en.length;

/** Like the desktop, one line per session view: pick an index once (e.g. on mount) and keep it. */
export function randomPlaceholderIndex(random: () => number = Math.random) {
  return Math.floor(random() * placeholderCount) % placeholderCount;
}

export function promptPlaceholder(index: number) {
  return (language === 'es' ? es : en)[index % placeholderCount];
}
