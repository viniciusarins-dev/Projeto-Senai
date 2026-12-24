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
3. A voz é gerada primeiro (frações de centavo). Se a fala passar do teto do plano, o pedido para em `needs_attention` sem gastar com vídeo.
4. A HeyGen grava só a parte personalizada, dentro de `DAILY_BUDGET_USD`.
5. `lib/montagem.js` une: parte personalizada, bloco fixo já pago (`assets/fixo.mp4`) e cartão com o nome. Só a parte nova é recodificada.
6. O vídeo fica em `checking`. No painel, alguém assiste e clica em **Aprovar e entregar**. Só então o cliente vê.

Vagas: um pedido novo é recusado se passar de `MAX_OPEN_ORDERS`, de `MAX_ORDERS_PER_DAY` ou do saldo da HeyGen.
Se o envio à HeyGen ficar sem resposta clara, o pedido vai para `needs_attention` e não é reenviado sozinho.
As peças fixas foram feitas com `scripts/pecas-fixas.sh` a partir do vídeo original da HeyGen.

## Publicar

1. **Supabase:** projeto `natal-encantado` (`agkfezwbovoaxyrufukr`, São Paulo) já criado, com banco e bucket privado. Falta copiar a chave *service_role* do painel para a Vercel.
2. **HeyGen:** avatar e voz já estão em `.env.example`. Falta `HEYGEN_API_KEY`.
3. **Mercado Pago:** com credenciais de teste, aponte o webhook de "Pagamentos" para `https://SEU-DOMINIO/api/webhooks/mercadopago` e copie a assinatura secreta para `MP_WEBHOOK_SECRET`.
4. **Vercel:** importe o repositório com *Root Directory* `natal-encantado` e cadastre as variáveis de `.env.example`. O plano gratuito da Vercel é para uso não comercial; confira os termos antes de vender.
5. Faça um pedido de teste completo e meça o prazo. Preencha `DELIVERY_TEXT`, `SELLER_NAME`, `SELLER_DOC` e o atendimento.
6. Troque para credenciais de produção, `MP_REQUIRE_LIVE=true` e, por fim, `SALES_OPEN=true`.

O Supabase chama `/api/cron` a cada minuto (`0003_agendador.sql`): encontra Pix pago cujo aviso se perdeu e vídeos parados. O cron diário da Vercel só faz a limpeza de dados antigos.

Para o pedido de validação com vendas fechadas: entre no painel e clique em **Fazer pedido de validação**, na mesma aba.

## Atendimento manual

Com `WHATSAPP_NUMBER` preenchido e sem Mercado Pago, o cliente registra o pedido e conclui pelo WhatsApp. No painel: **Marcar como pago** (a gravação começa sozinha) ou **Usar vídeo feito na HeyGen** (cole o ID do vídeo), e por fim **Copiar link do cliente**.

## Criativos

`node criativos/render.js 2` gera o vídeo e a thumbnail. Precisa de FFmpeg, Playwright e Python com numpy. O criativo 1 usa `criativos/originais/trecho-miguel.mp4`. A trilha é "Noite Feliz" (Gruber, 1818, domínio público), sintetizada por `criativos/trilha.py`.
