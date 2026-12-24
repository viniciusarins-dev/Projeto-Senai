# Validação de 23/12/2026

| Item | Resultado |
|---|---|
| Voz | Afonso, `9ce5f601f9e04382bb26141d5a3f839d`, pt-BR, idosa |
| Duração do roteiro demo | 43,3 s em velocidade 0,85; 46,3 s em 0,77 |
| Tempo para gerar a voz | 4,7 s e 4,8 s |
| Pronúncia | "Miguel" reconhecido 2 de 2 vezes em cada áudio por transcrição automática; falta ouvir |
| Vídeo real | `21fa745657a3b70556d6b045524ec09b`: 46,3 s, 1080x1920, 25 qps, Avatar 6 Turbo |
| Tempo de renderização | 2 min 28 s |
| Custo cobrado | vídeo US$ 2,30; avatar US$ 1,32 (uma vez) |
| Tamanho | 94 MB da HeyGen; 21 MB após compressão |

Estimativas da API da HeyGen (`/v3/pricing/estimate`) para 46,3 s em 1080p:

| Motor | US$ por vídeo |
|---|---|
| Avatar 6 Turbo | 2,30 |
| Avatar 6 | 4,60 |
| Voz avulsa (mesmo roteiro) | 0,007 |

Gerações gratuitas de voz usadas: 2 de 3.

## Vídeo híbrido (P08)

| Item | Resultado |
|---|---|
| Parte personalizada | `31f399ad14c95c68a8f0c36fbe7b507e`, 10,86 s, renderizada em 72 s |
| Saldo antes e depois | US$ 1,37 e US$ 0,87: **US$ 0,50** pelo vídeo |
| Voz | US$ 0,01 (saldo de 1,38 para 1,37) |
| Custo variável | US$ 0,51, cerca de R$ 2,81 com dólar a R$ 5,50 (suposição) |
| Bloco fixo | 28 s do vídeo `21fa745657a3b70556d6b045524ec09b`, sem nome nem conquista |
| Vídeo final | 43,6 s, 1080x1920, 24,6 MB (a HeyGen entrega 37,6 MB só do trecho) |
| Volume dos dois trechos | -15,7 LUFS em ambos |
| Montagem | 8 a 10 s nesta máquina, de 4 núcleos; não medida na Vercel |
| Cobrança da HeyGen | US$ 3,00/min, pelos segundos gerados; nenhum mínimo encontrado na documentação |

## Mercado Pago, ambiente de testes (API real)

Pix de R$ 19,90 criado pelo código do projeto com `live_mode: false`: QR Code e copia e cola recebidos, consulta e referência corretas, chamada repetida devolveu a mesma cobrança. Cobrança cancelada em seguida.
Falta testar: webhook com o site publicado e um Pix de produção pago de verdade.

## Supabase real

Projeto `xhnbvgegmqngjsjtyjor`. Sem acesso público a tabelas e funções, bucket privado, pagamento repetido ignorado, venda recusada sem saldo (teste desfeito ao final). Falta testar envio de vídeo ao storage.

## Produção (P13), 23/12/2026

| Teste real | Resultado |
|---|---|
| Site | https://natal-encantado-eight.vercel.app, HTTPS com HSTS |
| Celular (Pixel 7 emulado) | sem erros, sem rolagem lateral, vídeo carrega, plano Premium funciona |
| Vendas fechadas | compra pública recusada (503), botão desativado |
| Rotas protegidas | painel e cron 401 sem senha, webhook 401 sem assinatura |
| Montagem FFmpeg na Vercel | 30,1 s e 29,3 s (2 CPUs, São Paulo), 43,64 s de vídeo, 24,6 MB |

A montagem foi medida com o trecho real do Miguel numa rota temporária, já removida.

## Página (P14), 24/12/2026, site publicado

- Vídeo na primeira tela: capa de 77 KB, MP4 de 6,4 MB (antes 9,2), baixado só depois do toque, começa em menos de 1 s nesta rede.
- iPhone 13, Pixel 7 e iPhone SE (emulados no Chromium): vídeo, botões, planos, prévia e perguntas funcionam; sem erro nem rolagem lateral.
- Voz do Premium medida na HeyGen: 19,6 s no caso típico (vídeo de 52,4 s). O caso máximo dava 62,7 s, e os campos foram encurtados para 45 caracteres. O vídeo Premium ainda não foi gerado.

## Migração do banco, 24/12/2026

Projeto novo `agkfezwbovoaxyrufukr` (organização viniciusarins-dev's Org, São Paulo, plano gratuito). O antigo, `xhnbvgegmqngjsjtyjor`, estava vazio; não foi excluído e só teve o agendador desligado. As seções acima, anteriores a esta, foram medidas no antigo.
No novo, em teste real: 2 tabelas com RLS, 22 funções fechadas ao público, bucket privado, valor menor recusado, pagamento e fila sem duplicar, vídeo de 24,6 MB enviado, reproduzido por endereço assinado e baixado idêntico.

## Chaves de produção, 24/12/2026

- Pix de R$ 19,90 criado pelo site com a chave de produção (pedido 8FFA8C13), não pago e cancelado no painel.
- Aviso de criação enviado pelo Mercado Pago: um aceito com assinatura válida (200) e outro recusado (401); o motivo do segundo não foi apurado.
- HeyGen responde pelo site: Premium recusado por falta de saldo, Encantado aceito.

## Pedido real CB48A41E, 24/12/2026 (UTC)

- Pix de R$ 19,90 pago pelo dono; webhook assinado confirmou às 02:08:49, sem ação manual.
- HeyGen: 13,03 s gerados em 64 s; saldo de US$ 0,87 para US$ 0,22 (US$ 0,65).
- Vídeo de 45,8 s, 1080x1920, 25,9 MB, guardado às 02:10:39: 1 min 50 s após o pagamento. Parou na conferência humana, antes da liberação ao cliente.
- O 401 anterior era o formato IPN, sem assinatura verificável; com `source_news=webhooks` chegou só o aviso assinado.

## Preparação para o lançamento, 24/12/2026

- Capacidade: `ne_capacity` soma pedidos vendidos e reservas e compara com o saldo da HeyGen, o teto do dia e as vagas. Teste real com saldo de US$ 0,22: Encantado e Premium recusados (409) antes de criar Pix.
- Se o saldo não puder ser lido, a venda é recusada (503).
- O Pix passa a vencer em 32 minutos; a reserva da vaga dura 40.
- Pixel (PageView, ViewContent, InitiateCheckout, Purchase), Gmail e Premium: só testes simulados. Faltam o ID do pixel, a senha de app e um Premium real.
- `PREMIUM_OPEN=false` até um Premium real ser aprovado.

## Lançamento na Vercel, 24/12/2026

- Migração para o Netlify cancelada pelo dono; código guardado na branch `claude/natal-netlify`.
- Pix de produção DE224113 criado com vencimento de 32 minutos. Sem saldo na HeyGen, foi preciso publicar por cerca de um minuto uma versão com custo estimado menor, com as vendas fechadas; a versão normal voltou em seguida e recusou outro pedido (409).
- O agendador do banco só chama o site quando há Pix pendente ou vídeo em produção.
- DE224113 venceu às 03:36:52 UTC: a página passou a mostrar "O Pix venceu", sem código, e o Mercado Pago avisou às 03:38:11 (200).
- Aviso assinado de pagamento inexistente (03:25:39) dava 500; agora é ignorado com 200.
