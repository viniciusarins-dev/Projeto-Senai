#!/bin/bash
# Gera as peças reutilizáveis a partir do vídeo demonstrativo original da HeyGen (já pago).
# Uso: scripts/pecas-fixas.sh <bruto.mp4>
# Trecho 15,95-44,00 s: "Continue sendo essa criança..." até "Ho, ho, ho!", sem nome nem conquista.
set -e
IN=$1; A="$(dirname "$0")/../assets"
X="-c:v libx264 -profile:v high -level 4.1 -preset slow -crf 20 -maxrate 4500k -bufsize 9000k -pix_fmt yuv420p -r 25 -g 50 -video_track_timescale 12800 -colorspace bt709 -color_primaries bt709 -color_trc bt709"
# Cena de apoio: as luzes da árvore do próprio cenário, desfocadas.
ffmpeg -nostdin -v error -y -ss 20 -t 6 -i "$IN" -an -vf "crop=215:382:865:95,scale=1080:1920:flags=bicubic,gblur=sigma=16,eq=brightness=-0.03:saturation=1.15,fps=25" $X "$A/luzes.mp4" &
wait
# Bloco fixo: luzes (0,6 s) -> mensagem -> luzes. Entra por cópia, sem recodificar a cada pedido.
ffmpeg -nostdin -v error -y -ss 0.6 -t 1 -i "$A/luzes.mp4" -ss 15.60 -t 28.60 -i "$IN" -ss 0 -t 2 -i "$A/luzes.mp4" -filter_complex \
"[0:v]fps=25,settb=1/12800,setpts=PTS-STARTPTS[l];[1:v]fps=25,settb=1/12800,setpts=PTS-STARTPTS[m];[2:v]fps=25,settb=1/12800,setpts=PTS-STARTPTS[f];[l][m]xfade=duration=0.4:offset=0.2[a];[a][f]xfade=duration=0.4:offset=28.40,trim=0:29,setpts=PTS-STARTPTS[v]" -map '[v]' -an $X "$A/fixo.mp4"
# No bloco, a mensagem começa em 0,2 s; o áudio sai com o mesmo deslocamento e em -16 LUFS.
F="afade=t=in:d=0.04,afade=t=out:st=27.87:d=0.08"
I=$(ffmpeg -nostdin -hide_banner -ss 15.98 -t 27.95 -i "$IN" -vn -af "$F,ebur128" -f null - 2>&1 | awk '/^ +I:/{v=$2} END{print v}')
G=$(awk "BEGIN{print -16-($I)}")
ffmpeg -nostdin -v error -y -ss 15.98 -t 27.95 -i "$IN" -vn -af "$F,volume=${G}dB,alimiter=limit=0.9:level=0,adelay=580:all=1,apad=whole_dur=29,aresample=48000" -ac 2 -c:a aac -b:a 192k "$A/fixo-voz.m4a"
