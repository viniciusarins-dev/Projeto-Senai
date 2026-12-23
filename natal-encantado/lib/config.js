const bool = (v) => v === 'true'
export const cfg = () => {
  const e = process.env
  return {
    salesOpen: bool(e.SALES_OPEN),
    priceCents: Number(e.PRICE_CENTS || 1990),
    siteUrl: (e.SITE_URL || '').replace(/\/$/, ''),
    deliveryText: e.DELIVERY_TEXT || '',
    whatsapp: (e.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    supportEmail: e.SUPPORT_EMAIL || '',
    sellerName: e.SELLER_NAME || '',
    sellerDoc: e.SELLER_DOC || '',
    supabaseUrl: (e.SUPABASE_URL || '').replace(/\/$/, ''),
    supabaseKey: e.SUPABASE_SERVICE_ROLE_KEY || '',
    mpToken: e.MP_ACCESS_TOKEN || '',
    mpSecret: e.MP_WEBHOOK_SECRET || '',
    mpRequireLive: bool(e.MP_REQUIRE_LIVE),
    mpBase: e.MP_API_BASE || 'https://api.mercadopago.com',
    heygenKey: e.HEYGEN_API_KEY || '',
    heygenAvatar: e.HEYGEN_AVATAR_ID || '',
    heygenVoice: e.HEYGEN_VOICE_ID || '',
    heygenRatio: e.HEYGEN_ASPECT_RATIO || '9:16',
    heygenEngine: e.HEYGEN_ENGINE || 'heygen-avatar-6-turbo',
    heygenSpeed: Number(e.HEYGEN_SPEED || 1),
    heygenBase: e.HEYGEN_API_BASE || 'https://api.heygen.com',
    usdPerMinute: Number(e.HEYGEN_USD_PER_MINUTE || 3),
    dailyBudget: Number(e.DAILY_BUDGET_USD || 0),
    reviewAll: e.REVIEW_ALL !== 'false',
    resendKey: e.RESEND_API_KEY || '',
    emailFrom: e.EMAIL_FROM || '',
    adminToken: e.ADMIN_TOKEN || '',
    cronSecret: e.CRON_SECRET || '',
    pixelId: /^\d+$/.test(e.META_PIXEL_ID || '') ? e.META_PIXEL_ID : '',
  }
}
export const pixReady = (c) => Boolean(c.salesOpen && c.mpToken && c.mpSecret && c.siteUrl)
export const videoReady = (c) => Boolean(c.heygenKey && c.heygenAvatar && c.heygenVoice && c.dailyBudget > 0)
