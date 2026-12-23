// Usado pela prévia na página e pelo servidor: o cliente lê exatamente o que será gravado.
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const endDot = (s) => /[.!?…]$/.test(s) ? s : s + '.'

export function buildScript({ childName, pronunciation, achievement, message }) {
  const n = pronunciation || childName
  return [
    `Ho, ho, ho! Olá, ${n}! Aqui é o Papai Noel, falando diretamente do Polo Norte!`,
    `Soube que você ${endDot(achievement.charAt(0).toLowerCase() + achievement.slice(1))} Isso deixou sua família muito orgulhosa!`,
    message ? endDot(cap(message)) : 'Continue sendo essa criança carinhosa, curiosa e cheia de alegria.',
    'Meus duendes estão trabalhando bastante para preparar uma noite mágica.',
    'Desejo que você e toda a sua família tenham um Natal maravilhoso, cheio de amor, sorrisos e momentos inesquecíveis.',
    `Um grande abraço do Papai Noel! Ho, ho, ho! Feliz Natal, ${n}!`,
  ].join(' ')
}
