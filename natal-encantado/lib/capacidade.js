import { cfg, videoReady } from './config.js'
import { store } from './store.js'
import { getBalance } from './heygen.js'
import { PLANOS } from '../public/roteiro.js'

export const quote = (tier, c = cfg()) => PLANOS[tier].maxSeconds / 60 * c.usdPerMinute

/** Limites para o banco conferir. Lança erro se o saldo não puder ser lido: sem saldo conhecido, não se vende. */
export async function limits(c = cfg()) {
  const auto = videoReady(c), balance = auto ? await getBalance() : null
  if (auto && !Number.isFinite(balance)) throw new Error('Saldo da HeyGen ilegível')
  return { balance, budget: auto ? c.dailyBudget : null, maxOpen: c.maxOpen, maxDay: c.maxDay }
}

// A página consulta a cada visita; meio minuto de memória evita uma chamada à HeyGen por visitante.
let memo = { at: 0 }
export const forget = () => { memo = { at: 0 } }
/** Situação de cada plano para a página: open, full (sem capacidade) ou soon (ainda não lançado). */
export async function plans(owner) {
  const c = cfg()
  if (Date.now() - memo.at > 30000) {
    const cap = await limits(c).then((l) => store.rpc('ne_capacity', { p_balance: l.balance, p_budget: l.budget, p_max_open: l.maxOpen, p_max_day: l.maxDay }))
      .catch((e) => { console.error('Capacidade', e.message); return { slots: 0, usd: 0 } })
    memo = { at: Date.now(), cap }
  }
  const state = (t) => (memo.cap.slots > 0 && Number(memo.cap.usd) >= quote(t, c) ? 'open' : 'full')
  return { encantado: state('encantado'), premium: c.premiumOpen || owner ? state('premium') : 'soon' }
}
