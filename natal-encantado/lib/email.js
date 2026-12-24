import nodemailer from 'nodemailer'
import { cfg } from './config.js'

export const mailReady = (c = cfg()) => Boolean((c.gmailUser && c.gmailPass) || (c.resendKey && c.emailFrom))

/** Gmail com senha de app (sem custo e sem domínio próprio) ou Resend (exige domínio verificado). */
export async function sendMail({ to, subject, text }) {
  const c = cfg()
  if (c.gmailUser && c.gmailPass) {
    const t = nodemailer.createTransport(c.smtpUrl, { auth: { user: c.gmailUser, pass: c.gmailPass }, connectionTimeout: 10000, socketTimeout: 15000 })
    return t.sendMail({ from: { name: 'Natal Encantado', address: c.gmailUser }, to, subject, text })
  }
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${c.resendKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: c.emailFrom, to: [to], subject, text }), signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw new Error(String(r.status))
}
