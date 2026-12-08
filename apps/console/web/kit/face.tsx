/** Someone's face: the first letter of their name on one of six colours their name picks. A person is a circle; an agent's account, `square`, a rounded square, as everywhere in the console. */
export function Face({ name, square = false }: { name: string; square?: boolean }) {
  let sum = 0;
  for (const character of name) sum = (sum + character.charCodeAt(0)) % 6;
  return (
    <span className={`av c${sum + 1}${square ? " sq" : ""}`} aria-hidden="true">
      {[...name].slice(0, 1).join("").toUpperCase()}
    </span>
  );
}
