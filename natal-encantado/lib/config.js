const bool = (v) => v === 'true'
export const cfg = () => {
  const e = process.env
  return {
    salesOpen: bool(e.SALES_OPEN),
    premiumOpen: bool(e.PREMIUM_OPEN), // só depois de um Premium real aprovado
    prices: { encantado: Number(e.PRICE_ENCANTADO_CENTS || 1990), premium: Number(e.PRICE_PREMIUM_CENTS || 2990) },
    maxOpen: Number(e.MAX_OPEN_ORDERS || 5),
    maxDay: Number(e.MAX_ORDERS_PER_DAY || 10),
    siteUrl: (e.SITE_URL || '').replace(/\/$/, ''),
    deliveryText: e.DELIVERY_TEXT || '',
    whatsapp: (e.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    supportEmail: e.SUPPORT_EMAIL || '',
    sellerName: e.SELLER_NAME || '',
    sellerDoc: e.SELLER_DOC || '',
    sellerAddress: e.SELLER_ADDRESS || '',
    supabaseUrl: (e.SUPABASE_URL || '').replace(/\/$/, ''),
    supabaseKey: e.SUPABASE_SERVICE_ROLE_KEY || '',
    mpToken: e.MP_ACCESS_TOKEN || '',
    mpSecret: e.MP_WEBHOOK_SECRET || '',
    mpRequireLive: bool(e.MP_REQUIRE_LIVE),
    mpBase: e.MP_API_BASE || 'https://api.mercadopago.com',
    heygenKey: e.HEYGEN_API_KEY || '',
    heygenAvatar: e.HEYGEN_AVATAR_ID || '',
    heygenVoice: e.HEYGEN_VOICE_ID || '',
    heygenEngine: e.HEYGEN_ENGINE || 'heygen-avatar-6-turbo',
    heygenSpeed: Number(e.HEYGEN_SPEED || 0.77),
    heygenBase: e.HEYGEN_API_BASE || 'https://api.heygen.com',
    usdPerMinute: Number(e.HEYGEN_USD_PER_MINUTE || 3),
    dailyBudget: Number(e.DAILY_BUDGET_USD || 0),
    reviewAll: e.REVIEW_ALL === 'true',
    resendKey: e.RESEND_API_KEY || '',
    emailFrom: e.EMAIL_FROM || '',
    gmailUser: e.GMAIL_USER || '',
    gmailPass: (e.GMAIL_APP_PASSWORD || '').replace(/\s/g, ''),
    smtpUrl: e.SMTP_URL || 'smtps://smtp.gmail.com:465',
    adminToken: e.ADMIN_TOKEN || '',
    cronSecret: e.CRON_SECRET || '',
    pixelId: /^\d+$/.test(e.META_PIXEL_ID || '') ? e.META_PIXEL_ID : '',
  }
}
// owner: o dono, autenticado, faz o pedido real de validação com as vendas ainda fechadas.
export const pixReady = (c, owner = false) => Boolean((c.salesOpen || owner) && c.mpToken && c.mpSecret && c.siteUrl)
export const videoReady = (c) => Boolean(c.heygenKey && c.heygenAvatar && c.heygenVoice && c.dailyBudget > 0)
