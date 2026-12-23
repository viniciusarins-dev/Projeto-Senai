// Usado pela prévia na página e pelo servidor: o cliente lê exatamente o que será gravado.
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1)
const endDot = (s) => /[.!?…]$/.test(s) ? s : s + '.'

// maxSeconds: teto da parte personalizada, a única que tem custo por pedido.
export const PLANOS = {
  encantado: { nome: 'Encantado', maxSeconds: 14 },
  premium: { nome: 'Encantado Premium', maxSeconds: 28 },
}
export const LIMITES = { childName: 20, pronunciation: 20, achievement: 55, detail: 50, message: 60 }

// Bloco já gravado, igual para todos (assets/fixo.mp4).
export const FALA_FIXA = 'Continue sendo essa criança carinhosa, curiosa e cheia de alegria. Meus duendes estão trabalhando bastante para preparar uma noite mágica. Desejo que você e toda a sua família tenham um Natal maravilhoso, cheio de amor, sorrisos e momentos inesquecíveis. Um grande abraço do Papai Noel! Ho, ho, ho!'

/** Só a parte personalizada. */
export function buildScript({ tier, childName, pronunciation, achievement, detail, message }) {
  const n = pronunciation || childName, ach = endDot(low(achievement))
  if (tier !== 'premium') return `Ho, ho, ho! Olá, ${n}! Aqui é o Papai Noel! Soube que você ${ach} Que orgulho, ${n}!`
  return [`Ho, ho, ho! Olá, ${n}! Aqui é o Papai Noel!`, `Soube que você ${ach}`,
    detail && `Também me contaram que você ${endDot(low(detail))}`, message && endDot(cap(message)), `Que orgulho, ${n}!`].filter(Boolean).join(' ')
}
