# Natal Encantado

Vídeos personalizados do Papai Noel: página de venda, Pix, fila de geração e painel.

## Testar localmente (tudo simulado, sem custo)

```sh
npm install
npm test                 # Postgres embarcado + Mercado Pago e HeyGen simulados
npm run dev              # http://localhost:3000
```
Em outra aba: `/__pagar` simula o Pix do último pedido e `/__video-pronto` conclui o vídeo.
Painel local: `/admin.html`, senha `admin-token-de-teste-1234567890`.
Teste no navegador: `node scripts/e2e.cjs mobile 3000 <pasta-das-imagens>` (ou `desktop`).

## Como funciona

1. `POST /api/orders` valida, monta o roteiro, evita duplicados e cria o Pix.
2. `POST /api/webhooks/mercadopago` confere a assinatura e consulta o pagamento na API do Mercado Pago. Só `approved`, em BRL e com valor suficiente libera o pedido.
3. O pedido vai para `review` (com `REVIEW_ALL=true` ou texto sinalizado) ou `queued`.
4. A fila reserva o gasto dentro de `DAILY_BUDGET_USD` e envia à HeyGen.
5. O MP4 é copiado para um bucket privado. O cliente assiste por link temporário em `/pedido.html#token`.

Se o envio à HeyGen ficar sem resposta clara, o pedido vai para `needs_attention` e não é reenviado sozinho, para não pagar duas vezes.

## Publicar

1. **Supabase:** crie um projeto e execute `supabase/migrations/0001_natal_encantado.sql`. O bucket privado `ne-videos` é criado junto.
2. **HeyGen:** crie o avatar e a voz e preencha `HEYGEN_API_KEY`, `HEYGEN_AVATAR_ID` e `HEYGEN_VOICE_ID`.
3. **Mercado Pago:** com credenciais de teste, aponte o webhook de "Pagamentos" para `https://SEU-DOMINIO/api/webhooks/mercadopago` e copie a assinatura secreta para `MP_WEBHOOK_SECRET`.
4. **Vercel:** importe o repositório com *Root Directory* `natal-encantado` e cadastre as variáveis de `.env.example`. O plano gratuito da Vercel é para uso não comercial; confira os termos antes de vender.
5. Coloque o vídeo aprovado em `public/media/demo.mp4` e a capa em `public/media/demo.jpg`.
6. Faça um pedido de teste completo e meça o prazo. Preencha `DELIVERY_TEXT`, `SELLER_NAME`, `SELLER_DOC` e o atendimento.
7. Troque para credenciais de produção, `MP_REQUIRE_LIVE=true` e, por fim, `SALES_OPEN=true`.

O cron da Vercel está diário, e a fila anda principalmente pelos webhooks. O botão "Processar fila agora" do painel cobre qualquer atraso. Para mais segurança, chame `/api/cron` a cada minuto com `Authorization: Bearer CRON_SECRET`.

## Atendimento manual

Com `WHATSAPP_NUMBER` preenchido e sem Mercado Pago, o cliente registra o pedido e conclui pelo WhatsApp. No painel: **Marcar como pago**, depois **Aprovar e gravar** ou **Usar vídeo feito na HeyGen** (cole o ID do vídeo), e por fim **Copiar link do cliente**.

## Criativos

`node criativos/render.js 2` gera o vídeo e a thumbnail. Precisa de FFmpeg, Playwright e Python com numpy. O criativo 1 só roda com o vídeo real. A trilha é "Noite Feliz" (Gruber, 1818, domínio público), sintetizada por `criativos/trilha.py`.
