"""Generate BlockCraft's original instrumental soundtrack. No external samples.
Requires NumPy, SciPy and ffmpeg. Each track is deterministic and self-contained."""
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io.wavfile import write
import math, subprocess, tempfile
SR=32000
PI=np.pi
ROOT=Path(__file__).resolve().parents[1]/'assets/music'
ROOT.mkdir(parents=True,exist_ok=True)
def freq(m):return 440*2**((m-69)/12)
def lp(x,f):return sosfilt(butter(2,min(f,SR*.46),fs=SR,output='sos'),x)
def hp(x,f):return sosfilt(butter(2,f,fs=SR,btype='highpass',output='sos'),x)
def env(t,attack,release,d):
    return np.minimum(1,t/attack)*np.minimum(1,np.maximum(0,(d-t)/release))
def times(d):return np.arange(int(d*SR))/SR
def saw(t,f,octaves=9):
    p=2*PI*f*t
    return sum(np.sin(k*p)/k for k in range(1,min(octaves+1,int(SR*.46/f))))*.63
def kick():
    t=times(.32);phase=2*PI*(43*t+85*.026*(1-np.exp(-t/.026)))
    return np.tanh(1.7*(np.sin(phase)*np.exp(-t*15)+.15*np.sin(2*PI*1450*t)*np.exp(-t*110)))*env(t,.002,.035,.32)
def snare(rng):
    t=times(.30);n=rng.normal(0,1,len(t));wire=hp(n,1700)*np.exp(-t*23)
    clap=hp(n,850)*(np.exp(-t*65)+np.where(t>.012,np.exp(-np.maximum(t-.012,0)*90),0)*.38)
    return np.tanh((wire*.60+clap*.42+np.sin(2*PI*(184*t-46*t*t))*np.exp(-t*37)*.75))*env(t,.001,.025,.30)
def hat(rng,opened=False):
    d=.22 if opened else .065;t=times(d)
    n=hp(rng.normal(0,1,len(t)),6100)
    metallic=sum(np.sign(np.sin(2*PI*k*t)) for k in [3531,4517,5783,6793])/4
    return np.tanh(n*.65+metallic*.32)*np.exp(-t*(23 if opened else 80))*env(t,.001,.012,d)
def bass(m,d,beat,kind=0,pitch=0):
    t=times(d);f=freq(m)
    ph=2*PI*(f*t+pitch*f*.025*(1-np.exp(-t/.025)))
    sub=np.sin(ph)
    if kind==1:
        x=(saw(t,f*2,8)*.62+saw(t,f*2*1.005,8)*.42+np.sin(2*ph)*.33)
        drive=np.tanh(2.8*x)
        return (.58*sub+.65*lp(drive,3500))*env(t,.006,.035,d)*(.92+.08*np.cos(2*PI*t/beat*2))
    wob=.5+.5*np.sin(2*PI*t/beat*(2 if kind==0 else .75)+.2)
    growl=np.sin(2*ph+3.1*wob*np.sin(3*ph))*.55+saw(t,f*2,9)*.54
    growl=np.tanh(growl*2.7)*(.32+.68*wob)
    return (.62*sub+.66*lp(growl,6200))*env(t,.006,.036,d)
def lead(m,d,kind=0):
    t=times(d);f=freq(m)
    if kind==1: # saturated power-chord/plucked-string colour, not a sampled guitar
        x=(saw(t,f,12)*.5+saw(t,f*1.004,12)*.42+np.sin(2*PI*f*1.5*t)*.2)
        return lp(np.tanh(x*4),4800)*env(t,.004,.046,d)*np.exp(-t*1.45)
    vibrato=.003*f*np.sin(2*PI*5*t)
    x=saw(t,f*.997,7)*.38+saw(t,f*1.003,7)*.38+np.sin(2*PI*f*t+vibrato*.1)*.42
    return lp(x,3800)*env(t,.015,.075,d)*(.75+.25*np.exp(-t*2))
def pad(notes,d,side):
    t=times(d);x=np.zeros(len(t))
    for n in notes:
        f=freq(n)
        x+=.24*np.sin(2*PI*f*t+.4*side)+.13*saw(t,f*(1+side*.0025),6)
    return lp(x,2000)*env(t,.16,.28,d)
def compose(name,bpm,roots,hook,kind,seed):
    rng=np.random.default_rng(seed);beat=60/bpm;bar=4*beat;bars=24;N=round(bars*bar*SR)
    drums=np.zeros((N,2),np.float32);music=drums.copy()
    def add(bus,start,x,amp=1,pan=0):
        i=round(start*SR);length=len(x)
        if i>=N:return
        x=np.asarray(x[:N-i],dtype=np.float32)*amp
        bus[i:i+len(x),0]+=x*np.sqrt((1-pan)*.5);bus[i:i+len(x),1]+=x*np.sqrt((1+pan)*.5)
    k=kick();s=snare(rng);h=hat(rng);oh=hat(rng,True)
    kick_starts=[]
    for b in range(bars):
        start=b*bar;root=roots[b%len(roots)];drop=(4<=b<12 or b>=16);quiet=12<=b<16
        # Pulsing opening immediately; full drop after four bars.
        kick_positions=([0,1.5,2.75,3.5] if b%2==0 else [0,.75,2.5,3.25]) if (drop and kind!=1) else ([0,.75,2,2.75,3.5] if drop else [0,2.5])
        if quiet:kick_positions=[0,2]
        for pos in kick_positions:
            kick_starts.append(start+pos*beat);add(drums,start+pos*beat,k,.76 if drop else .58)
        for pos in ([1,3] if kind==1 else [2]):
            add(drums,start+pos*beat,s,.69 if drop else .49, .03)
        for i in range(16):
            if i%2==0 or (drop and (i%4==3 or b%4==3)):
                add(drums,start+i*beat/4,h,(.14 if i%4==0 else .09)*(1 if drop else .70),(-.28 if i%2==0 else .24))
        for pos in [1.5,3.5]:
            if drop:add(drums,start+pos*beat,oh,.14,.32)
        if b%4==3:
            for j in range(4):add(drums,start+(3+j*.25)*beat,s,.16+.065*j,-.12+j*.08)
        notes=[root+24,root+27,root+31,root+38] # original minor voicings
        if b%4==1:notes[-1]=root+36
        for side in [-1,1]:
            add(music,start,pad(notes,bar,side),(.12 if drop else .23),side*.75)
        if drop:
            offsets=[(0,.64,0),(.75,.20,0),(1,.40,7),(1.5,.38,0),(2.25,.25,12),(2.75,.65,0),(3.5,.36,3)] if kind!=1 else [(0,.46,0),(.5,.22,0),(.75,.22,0),(1,.64,7),(2,.46,0),(2.5,.22,0),(2.75,.22,3),(3,.84,0)]
            if b%2:offsets=[(x,d,(n if i%3!=1 else 0)) for i,(x,d,n) in enumerate(offsets)]
            for pos,d,n in offsets:
                add(music,start+pos*beat,bass(root+n,d*beat,beat,kind,pitch=.12 if b%4==3 else 0),.55)
                if kind==1:
                    for side in [-1,1]:
                        add(music,start+pos*beat,lead(root+12+n,d*beat,1),.115,side*.80)
                        add(music,start+pos*beat,lead(root+19+n,d*beat,1),.075,side*.80)
        else:
            for pos in [0,2]:add(music,start+pos*beat,bass(root,1.72*beat,beat,kind),.31)
        # Custom melody with variations; echo is shorter than a bar and cut at the loop.
        pattern=hook[b%len(hook)]
        if (drop or b<4 or quiet):
            for i,(pos,n,dur) in enumerate(pattern):
                note=root+24+n
                sig=lead(note,dur*beat,kind)
                amt=.24 if quiet or kind==2 else .165
                add(music,start+pos*beat,sig,amt,.15 if i%2 else -.15)
                add(music,start+(pos+.375)*beat,sig,amt*.24,-.56 if i%2 else .56)
                if (b%8<4 and kind!=1) or quiet:add(music,start+pos*beat,lead(note+12,dur*beat,kind),amt*.31,.4)
        if b in [3,15,23]:
            d=beat*1.75;t=times(d);noise=hp(rng.normal(0,1,len(t)),2200)
            add(music,start+bar-d,np.tanh(noise)*np.power(t/d,2)*env(t,.01,.05,d),.18)
    # Side-chain ducking and gentle limiting keep SFX intelligible.
    duck=np.ones(N,np.float32)
    for ks in kick_starts:
        i=round(ks*SR);t=times(.24);span=min(N-i,len(t))
        duck[i:i+span]*=(1-.46*np.exp(-t[:span]*20)).astype(np.float32)
    mix=drums+music*duck[:,None]
    mix=np.tanh(mix*1.15)
    fade=round(.018*SR);mix[:fade]*=np.linspace(0,1,fade)[:,None];mix[-fade:]*=np.linspace(1,0,fade)[:,None]
    with tempfile.TemporaryDirectory() as td:
        wav=Path(td)/'mix.wav';write(wav,SR,(mix*32767*.90).astype(np.int16))
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-af','loudnorm=I=-16:LRA=6:TP=-1.5','-ar','32000','-c:a','libmp3lame','-b:a','80k',str(ROOT/(name+'.mp3'))],check=True)
    print(name,round(N/SR,1),'sec',(ROOT/(name+'.mp3')).stat().st_size,'bytes',flush=True)
hooks=[
[[(0,7,.6),(.75,10,.21),(1,12,.5),(1.75,5,.24),(2.5,3,.6),(3.25,7,.52)],[(0,10,.74),(1,7,.45),(2,5,.43),(2.75,3,.3),(3.25,0,.63)],[(0,3,.42),(.5,7,.42),(1.25,12,.55),(2,10,.56),(3,7,.5)],[(0,7,.55),(1,5,.5),(1.75,3,.48),(2.75,2,.4),(3.25,7,.5)]],
[[(0,0,.44),(.5,3,.4),(1.25,7,.62),(2.25,5,.38),(3,3,.71)],[(0,7,.46),(.75,5,.42),(1.5,3,.42),(2.25,0,.55),(3.25,7,.34)],[(0,0,.45),(.5,7,.42),(1.5,10,.42),(2.25,7,.61),(3.25,3,.44)],[(0,5,.46),(.75,3,.42),(1.5,2,.43),(2.25,0,.92)]],
[[(0,12,1.0),(1.5,7,.43),(2,10,.78),(3.25,7,.45)],[(0,5,.74),(1,7,.7),(2.25,12,1.1),(3.6,10,.2)],[(0,7,.8),(1.25,3,.5),(2,10,1.1),(3.5,7,.31)],[(0,5,.74),(1.25,3,.44),(2,2,.66),(3,0,.7)]]]
compose('neon-quarry',144,[29,32,27,34],hooks[0],0,1926)
compose('iron-pulse',104,[28,31,26,33],hooks[1],1,6217)
compose('skyline-drift',138,[30,33,26,28],hooks[2],2,8501)
