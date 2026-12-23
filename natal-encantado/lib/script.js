import { createHash } from 'node:crypto'
import { buildScript, LIMITES as L } from '../public/roteiro.js'

const clean = (v) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>{}\[\]\\]/g, ' ').replace(/\s+/g, ' ').trim()

// Termos que mandam o pedido para revisão humana. Não bloqueia: só impede geração automática.
const FLAG = /\b(porra|caralh\w*|merda|put[ao]s?|foda\w*|fod[ea]r?|buceta|viad\w*|bosta|cuz[aã]o|idiota|burr[ao]|gord[ao]|fei[ao]|matar|morrer|morte|morreu|arma|droga|sex\w*|pelad\w*|nazis\w*|hitler|bolsonaro|lula|endere[çc]o|senha|segredo|sozinh[ao])\b/i
const CONTACT = /https?:|www\.|@|\d{4,}|\.com\b/i

export function validate(input) {
  const errors = {}, tier = input?.tier === 'premium' ? 'premium' : 'encantado', premium = tier === 'premium'
  const childName = clean(input?.childName), pronunciation = clean(input?.pronunciation)
  const achievement = clean(input?.achievement).replace(/^(que\s+)?voc[êe]\s+/i, '').replace(/[.!]+$/, '')
  const detail = premium ? clean(input?.detail).replace(/^(que\s+)?voc[êe]\s+/i, '').replace(/[.!]+$/, '') : ''
  const message = premium ? clean(input?.message) : '', email = clean(input?.email).toLowerCase()
  const NAME = /^[\p{L}][\p{L}'’ -]*$/u
  if (!NAME.test(childName) || childName.length > L.childName || childName.split(' ').length > 2) errors.childName = 'Informe só o primeiro nome (até 2 palavras, sem números).'
  if (pronunciation && (!NAME.test(pronunciation) || pronunciation.length > L.pronunciation)) errors.pronunciation = 'Use apenas letras e hífens, até 20 caracteres.'
  if (achievement.length < 5 || achievement.length > L.achievement) errors.achievement = 'Complete a frase com 5 a 55 caracteres.'
  if (premium && (detail.length < 5 || detail.length > L.detail)) errors.detail = 'Complete a frase com 5 a 50 caracteres.'
  if (message.length > L.message) errors.message = 'Use no máximo 60 caracteres.'
  for (const [k, v] of Object.entries({ achievement, detail, message })) if (CONTACT.test(v)) errors[k] = 'Não inclua links, telefones, e-mails ou números longos.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) errors.email = 'Informe um e-mail válido.'
  if (input?.adult !== true) errors.adult = 'Confirme que você é o responsável adulto e aceita os termos.'
  const flagged = FLAG.test(`${childName} ${pronunciation} ${achievement} ${detail} ${message}`)
  return { ok: !Object.keys(errors).length, errors, data: { tier, childName, pronunciation, achievement, detail, message, email, flagged } }
}

export { buildScript }

export const dedupeKey = (d) => createHash('sha256')
  .update(JSON.stringify([d.tier, d.email, d.childName, d.pronunciation, d.achievement, d.detail, d.message].map((s) => s.toLowerCase()))).digest('hex')
