// La mascotte : une petite gamelle qui réagit à ce qui se passe.

const FACES = {
  happy: '<circle cx="47" cy="61" r="4.6" class="m-ink-f"/><circle cx="73" cy="61" r="4.6" class="m-ink-f"/><path d="M52 71q8 7 16 0" class="m-ink"/>',
  hungry: '<circle cx="47" cy="60" r="4.6" class="m-ink-f"/><circle cx="73" cy="60" r="4.6" class="m-ink-f"/><ellipse cx="60" cy="74" rx="5" ry="6" class="m-ink-f"/>',
  party: '<path d="M42 62q5-7 10 0M68 62q5-7 10 0" class="m-ink"/><path d="M50 69q10 11 20 0z" class="m-ink-f"/>',
  worried: '<path d="M41 52l9 3M79 52l-9 3" class="m-ink"/><circle cx="47" cy="61" r="4.2" class="m-ink-f"/><circle cx="73" cy="61" r="4.2" class="m-ink-f"/><path d="M52 75q8-6 16 0" class="m-ink"/>',
  wink: '<path d="M42 61h10" class="m-ink"/><circle cx="73" cy="61" r="4.6" class="m-ink-f"/><path d="M52 70q8 7 16 0" class="m-ink"/>',
};

export function mascotSVG(mood = 'happy', cls = 'mascot') {
  const steam = mood === 'party'
    ? '<g class="m-steam"><path d="M42 18q-4-5 0-10" /><path d="M60 15q-4-5 0-10" /><path d="M78 18q-4-5 0-10" /></g>'
    : '';
  return `<svg class="${cls}" viewBox="0 0 120 100" role="img" aria-label="Gamelle, la mascotte">
    ${steam}
    <path d="M30 30 Q60 6 90 30" class="m-ink m-handle"/>
    <rect x="18" y="38" width="84" height="54" rx="18" class="m-body"/>
    <rect x="12" y="27" width="96" height="16" rx="8" class="m-lid"/>
    <rect x="54" y="24" width="12" height="6" rx="3" class="m-lid"/>
    <circle cx="36" cy="72" r="5.5" class="m-cheek"/><circle cx="84" cy="72" r="5.5" class="m-cheek"/>
    ${FACES[mood] || FACES.happy}
  </svg>`;
}

const TAP_LINES = [
  'Une gamelle bien remplie, c’est une semaine réussie.',
  'Les restes d’hier, c’est le plat du jour de demain.',
  'Pas de panique, il reste toujours des pâtes.',
  'Je suis en inox de la tête aux pieds. Enfin, surtout la tête.',
  'Un oignon de plus n’a jamais fait de mal à personne.',
  'On ne gâche pas, on recycle avec style.',
  'Si tu cuisines pour quatre, je te garde trois portions au chaud.',
  'Mon plat préféré ? Celui qui est déjà prévu.',
];
export const randomLine = () => TAP_LINES[Math.floor(Math.random() * TAP_LINES.length)];
