"""Cycle-accurate reference simulator for Operation Aegis designs.
Pulse semantics: a unit's output exists only on cycle start+lat. DELAY is the only storage.
Banks: n copies (round-robin by request tag) behind DEMUX/MUX (1 cycle each, 10 G per way)
PIPE(k): busy period ceil(L/k), latency L+floor((k-1)/3), +round(0.15c) G per extra stage per copy."""
import hashlib, math, random
from math import ceil
BASE={'TRNG':(250,5),'MOD_EXP':(400,10),'HASH':(150,3),'VAULT':(100,1),'MOD_MUL':(100,2),'MOD_ADD':(20,1),'MOD_SUB':(20,1)}
PIPEABLE={'MOD_EXP','HASH','MOD_MUL'}
def is_prime(n):
    if n<2: return False
    for p in (2,3,5,7,11,13,17,19,23,29,31,37):
        if n%p==0: return n==p
    d,s=n-1,0
    while d%2==0: d//=2; s+=1
    for a in (2,3,5,7,11,13,17,19,23,29,31,37):
        x=pow(a,d,n)
        if x in (1,n-1): continue
        for _ in range(s-1):
            x=x*x%n
            if x==n-1: break
        else: return False
    return True
rng0=random.Random(2024)
while True:
    q=rng0.getrandbits(62)|(1<<61)|1
    if is_prime(q) and is_prime(2*q+1): break
p=2*q+1; G=4
def H(C,ID):
    b=C.to_bytes(8,'big')+b'|'+ID.to_bytes(8,'big')
    return int.from_bytes(hashlib.sha256(b).digest(),'big')%q

def unit_info(node):
    t=node['type']
    if t=='DELAY': return 5*node['d'],node['d'],1,1
    c,L=BASE[t]; n=node.get('n',1); k=node.get('k',1)
    assert k==1 or t in PIPEABLE, f"{t} cannot be pipelined"
    P=ceil(L/k); lat=L+(k-1)//3
    cost=n*(c+round(0.15*c)*(k-1))
    if n>1:
        ways=1 if t=='TRNG' else 2
        cost+=10*n*ways; lat+=ways
    return cost,lat,P,n

class Wire:   # value + linear form over secrets {var: coef mod q}; public=True means observable
    __slots__=('v','vec','public','tag')
    def __init__(s,v,vec,public,tag): s.v,s.vec,s.public,s.tag=v,vec,public,tag

def lin(a,b,sign=1):
    r=dict(a)
    for k,v in b.items(): r[k]=(r.get(k,0)+sign*v)%q
    return {k:v for k,v in r.items() if v}

def simulate(design,II,N=40,seed=1):
    rnd=random.Random(seed)
    S=rnd.randrange(1,q); Y=pow(G,S,p)
    nodes=design['nodes']; events={}; errors=[]; starts={}
    T=[i*II+50 for i in range(N)]
    IDs=[rnd.getrandbits(60) for _ in range(N)]
    truth={}
    order=list(nodes)   # given in topological order
    for name in order:
        nd=nodes[name]; t=nd['type']; out={}
        if t=='ID':
            for i in range(N): out[T[i]]=Wire(IDs[i],{},True,i)
        elif t=='TRNG':
            cost,lat,P,n=unit_info(nd)
            for i in range(N):
                oc=T[i]+nd['at']; var=f"{name}#{i}"; val=rnd.randrange(q)
                truth[(name,i)]=val
                out[oc]=Wire(val,{var:1},False,i)
                starts.setdefault((name,i%n),[]).append(oc-lat)
        else:
            ins=[events[s] for s in nd['in']]
            cost,lat,P,n=unit_info(nd)
            cycles=set().union(*[set(e) for e in ins])
            for c in sorted(cycles):
                got=[e.get(c) for e in ins]
                if any(g is None for g in got):
                    errors.append(f"{name}: input desync at cycle {c} (missing operand)"); continue
                tags={g.tag for g in got}
                if len(tags)>1: errors.append(f"{name}: mixes requests {tags} at cycle {c}"); continue
                tag=tags.pop()
                if t!='DELAY': starts.setdefault((name,tag%n),[]).append(c)
                a=got[0]; b=got[1] if len(got)>1 else None
                if t=='DELAY': w=Wire(a.v,a.vec,a.public,tag)
                elif t=='MOD_EXP': w=Wire(pow(G,a.v,p),{},True,tag)          # declassified commitment
                elif t=='HASH': w=Wire(H(a.v,b.v),{},True,tag)
                elif t=='VAULT': w=Wire((S+a.v)%q,lin({'S':1},a.vec),True,tag)  # declassified masked secret
                elif t in('MOD_ADD','MOD_SUB'):
                    sg=1 if t=='MOD_ADD' else -1
                    w=Wire((a.v+sg*b.v)%q,lin(a.vec,b.vec,sg),a.public and b.public,tag)
                elif t=='MOD_MUL':
                    if a.vec and b.vec: errors.append(f"{name}: product of two secret-dependent values"); continue
                    s_,o=(a,b) if not a.vec else (b,a)
                    w=Wire(a.v*b.v%q,{k:v*s_.v%q for k,v in o.vec.items()},a.public and b.public,tag)
                out[c+lat]=w
        events[name]=out
    # busy-period check
    for (name,copy),st in starts.items():
        nd=nodes[name]; _,_,P,_=unit_info(nd); st.sort()
        for x,y in zip(st,st[1:]):
            if y-x<P: errors.append(f"{name}[copy {copy}] restarted after {y-x} cycles, busy period {P}"); break
    # functional check
    outs={k:events[v] for k,v in design['outputs'].items()}
    lats=[]; func_ok=True
    for i in range(N):
        got={}
        for k,ev in outs.items():
            hits=[(c,w) for c,w in ev.items() if w.tag==i]
            if len(hits)!=1: func_ok=False; errors.append(f"output {k} for request {i}: {len(hits)} values"); continue
            got[k]=hits[0]
        if len(got)<3: continue
        C,e,z=got['C'][1].v,got['e'][1].v,got['z'][1].v
        r=truth[(design['nonce'],i)]
        ok=(C==pow(G,r,p) and e==H(C,IDs[i]) and z==(r+e*S)%q and pow(G,z,p)==C*pow(Y,e,p)%p)
        if not ok: func_ok=False; errors.append(f"request {i}: wrong output")
        lats.append(max(c for c,_ in got.values())-T[i])
    # security check
    sec=[]
    all_wires=[w for ev in events.values() for w in ev.values()]
    for name,ev in events.items():
        for w in ev.values():
            if w.vec.get('S') and all(k=='S' for k in w.vec): sec.append(f"wire out of '{name}' carries {w.vec['S']}*S unmasked"); break
    obs=[w.vec for name,ev in events.items() for w in ev.values() if w.public and w.vec]
    obs+=[w.vec for w in outs['z'].values()]
    if in_span(obs): sec.append("S is a linear combination of observable wires (algebraic leak)")
    used={}
    for (name,i) in truth: pass
    area=sum(unit_info(nd)[0] for nd in nodes.values() if nd['type']!='ID')
    return dict(area=area,lat=max(lats) if lats else None,lat_set=set(lats),II=II,
                functional=func_ok and not errors,errors=errors[:5],secure=not sec,sec=sec)

def in_span(vecs):
    vars_=sorted({k for v in vecs for k in v}); 
    if 'S' not in vars_: return False
    idx={k:j for j,k in enumerate(vars_)}
    rows=[[v.get(k,0) for k in vars_] for v in vecs]
    target=[1 if k=='S' else 0 for k in vars_]
    def rank(M):
        M=[r[:] for r in M]; rk=0; cols=len(vars_)
        for c in range(cols):
            piv=next((i for i in range(rk,len(M)) if M[i][c]%q),None)
            if piv is None: continue
            M[rk],M[piv]=M[piv],M[rk]; inv=pow(M[rk][c],-1,q)
            M[rk]=[x*inv%q for x in M[rk]]
            for i in range(len(M)):
                if i!=rk and M[i][c]: f=M[i][c]; M[i]=[(x-f*y)%q for x,y in zip(M[i],M[rk])]
            rk+=1
        return rk
    return rank(rows)==rank(rows+[target])
