"""Trilha original sintetizada: 'Noite Feliz' (Gruber, 1818, domínio público) em timbre de caixinha de música."""
import sys, wave, numpy as np
SR=44100; dur=float(sys.argv[2]); beat=0.62
N=dict(C=0,D=2,E=4,F=5,G=7,A=9,B=11)
def hz(n): return 440*2**((N[n[0]]+12*(int(n[1])+1)-69)/12)
mel=[('G5',1.5),('A5',.5),('G5',1),('E5',3)]*2+[('D6',2),('D6',1),('B5',3),('C6',2),('C6',1),('G5',3)]+\
    [('A5',2),('A5',1),('C6',1.5),('B5',.5),('A5',1),('G5',1.5),('A5',.5),('G5',1),('E5',3)]*2+\
    [('D6',2),('D6',1),('F6',1.5),('D6',.5),('B5',1),('C6',3),('E6',3),('C6',1.5),('G5',.5),('E5',1),('G5',1.5),('F5',.5),('D5',1),('C5',6)]
ch=['C3 E4 G4']*4+['G3 B3 F4']*2+['C3 E4 G4']*2+(['F3 A3 C4']*2+['C3 E4 G4']*2)*2+['G3 B3 F4']*2+['C3 E4 G4']*3+['G3 B3 F4']+['C3 E4 G4']*2
out=np.zeros((int((dur+4)*SR),2))
def hit(t,f,a,decay,pan):
    i=int(t*SR)
    if i>=len(out): return
    x=np.arange(int(SR*decay*3))/SR
    s=sum(k*np.sin(2*np.pi*f*m*x)*np.exp(-x*m**.6/decay*2) for m,k in((1,1),(2.0,.25),(4.01,.18),(6.8,.05)))*a*np.minimum(x/.004,1)
    e=min(len(s),len(out)-i); out[i:i+e]+=s[:e,None]*[1-pan,pan]
t0=0
while t0<dur:
    t=t0
    for n,b in mel: hit(t,hz(n),.32,1.3,.55); t+=b*beat
    for m,c in enumerate(ch):
        for k,n in enumerate(c.split()): hit(t0+(m*3+k)*beat,hz(n),.13,1.6,.4)
    t0=t
d=int(.11*SR)
for k in range(1,5): out[d*k:]+=out[:-d*k]*.22/k   # reverberação simples
out=out[:int(dur*SR)]; f=int(1.5*SR); out[-f:]*=np.linspace(1,0,f)[:,None]
out=(out/np.abs(out).max()*.7*32767).astype('<i2')
with wave.open(sys.argv[1],'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(out.tobytes())
