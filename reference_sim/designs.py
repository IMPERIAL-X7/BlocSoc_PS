import math, copy
from sim import simulate
def D(**kw): return kw
def std(exp={}, hash_={}, trng={}, mul={}, L_exp=10, L_h=3, L_m=2, L_t=0):
    """Canonical secure datapath z = (r + eV) - em, timed from the unit latencies."""
    e_at=L_exp+L_h
    return {'nodes':{
      'ID':D(type='ID'),
      'trng_r':D(type='TRNG',at=0,**trng),
      'exp':D(type='MOD_EXP',**{'in':['trng_r']},**exp),
      'd_id':D(type='DELAY',d=L_exp,**{'in':['ID']}),
      'hash':D(type='HASH',**{'in':['exp','d_id']},**hash_),
      'trng_m':D(type='TRNG',at=e_at-1,**trng),
      'vault':D(type='VAULT',**{'in':['trng_m']}),
      'd_m':D(type='DELAY',d=1,**{'in':['trng_m']}),
      'mul_ev':D(type='MOD_MUL',**{'in':['hash','vault']},**mul),
      'mul_em':D(type='MOD_MUL',**{'in':['hash','d_m']},**mul),
      'd_r':D(type='DELAY',d=e_at+L_m,**{'in':['trng_r']}),
      'add':D(type='MOD_ADD',**{'in':['d_r','mul_ev']}),
      'd_em':D(type='DELAY',d=1,**{'in':['mul_em']}),
      'sub':D(type='MOD_SUB',**{'in':['add','d_em']}),
    },'outputs':{'C':'exp','e':'hash','z':'sub'},'nonce':'trng_r'}

A1=std()
A2={'nodes':{
  'ID':D(type='ID'),'trng_r':D(type='TRNG',at=0),
  'exp':D(type='MOD_EXP',**{'in':['trng_r']}),'d_id':D(type='DELAY',d=10,**{'in':['ID']}),
  'hash':D(type='HASH',**{'in':['exp','d_id']}),
  'trng_m':D(type='TRNG',at=12),'vault':D(type='VAULT',**{'in':['trng_m']}),
  'd_m':D(type='DELAY',d=1,**{'in':['trng_m']}),
  'mul_ev':D(type='MOD_MUL',**{'in':['hash','vault']}),'mul_em':D(type='MOD_MUL',**{'in':['hash','d_m']}),
  'd_r':D(type='DELAY',d=15,**{'in':['trng_r']}),
  'sub':D(type='MOD_SUB',**{'in':['d_r','mul_em']}),          # u = r - em
  'd_ev':D(type='DELAY',d=1,**{'in':['mul_ev']}),
  'add':D(type='MOD_ADD',**{'in':['sub','d_ev']}),            # z = u + eV
  'd_C':D(type='DELAY',d=7,**{'in':['exp']}),'d_e':D(type='DELAY',d=4,**{'in':['hash']}),
 },'outputs':{'C':'d_C','e':'d_e','z':'add'},'nonce':'trng_r'}
A3={'nodes':{
  'ID':D(type='ID'),'trng_r':D(type='TRNG',at=0),
  'exp':D(type='MOD_EXP',**{'in':['trng_r']}),'d_id':D(type='DELAY',d=10,**{'in':['ID']}),
  'hash':D(type='HASH',**{'in':['exp','d_id']}),
  'd_r1':D(type='DELAY',d=11,**{'in':['trng_r']}),
  'vault':D(type='VAULT',**{'in':['d_r1']}),                  # mask := r  (saves a TRNG)
  'd_r2':D(type='DELAY',d=1,**{'in':['d_r1']}),
  'sub':D(type='MOD_SUB',**{'in':['vault','d_r2']}),          # V - r = S  !!
  'mul':D(type='MOD_MUL',**{'in':['hash','sub']}),
  'd_r3':D(type='DELAY',d=3,**{'in':['d_r2']}),
  'add':D(type='MOD_ADD',**{'in':['d_r3','mul']}),
 },'outputs':{'C':'exp','e':'hash','z':'add'},'nonce':'trng_r'}
A_vm=copy.deepcopy(A3)   # V-m loophole with a real mask TRNG
A_vm['nodes']={'ID':D(type='ID'),'trng_r':D(type='TRNG',at=0),
  'exp':D(type='MOD_EXP',**{'in':['trng_r']}),'d_id':D(type='DELAY',d=10,**{'in':['ID']}),
  'hash':D(type='HASH',**{'in':['exp','d_id']}),'trng_m':D(type='TRNG',at=11),
  'vault':D(type='VAULT',**{'in':['trng_m']}),'d_m':D(type='DELAY',d=1,**{'in':['trng_m']}),
  'sub':D(type='MOD_SUB',**{'in':['vault','d_m']}),'mul':D(type='MOD_MUL',**{'in':['hash','sub']}),
  'd_r':D(type='DELAY',d=15,**{'in':['trng_r']}),'add':D(type='MOD_ADD',**{'in':['d_r','mul']})}
B1=std(exp=dict(k=2))
B2=std(exp=dict(k=5),hash_=dict(k=2),trng=dict(n=3),L_exp=11)
B3=std(exp=dict(n=10),hash_=dict(n=3),mul=dict(n=2),trng=dict(n=5),L_exp=12,L_h=5,L_m=4)
B4=std(exp=dict(k=10),hash_=dict(k=3),mul=dict(k=2),trng=dict(n=5),L_exp=13)
broken=std(); del broken['nodes']['d_id']; broken['nodes']['hash']['in']=['exp','ID']

def pts(kind,J,Jref):
    lo,hi,R={'Ai':(5,15,2.0),'As':(20,50,1.3),'B':(70,100,3.0)}[kind]
    return lo+(hi-lo)*min(1,max(0,1-math.log(J/Jref)/math.log(R)))
res={}
for name,d,II,part in [('A1',A1,10,'A'),('A2',A2,10,'A'),('A3',A3,10,'A'),('A_vm',A_vm,10,'A'),
                       ('B1',B1,5,'B'),('B2',B2,2,'B'),('B3',B3,1,'B'),('B4',B4,1,'B'),
                       ('B1@II4',B1,4,'B'),('desync',broken,10,'A')]:
    r=simulate(d,II); res[name]=r
    print(f"{name:7} II={II:2} area={r['area']:6} lat={r['lat']} func={r['functional']} secure={r['secure']}",
          ("errors="+str(r['errors'][:2])) if r['errors'] else "", ("sec="+str(r['sec'])) if r['sec'] else "")
JAs=1525*17; JAi=1165*16; JB=lambda r:r['area']**1.5*r['II']*r['lat']; JBr=JB(res['B1'])
print()
for n in ('A1','A2'): print(n,'points',round(pts('As',res[n]['area']*res[n]['lat'],JAs),1))
for n in ('A3','A_vm'): print(n,'points',round(pts('Ai',res[n]['area']*res[n]['lat'],JAi),1))
for n in ('B1','B2','B3','B4'): print(n,'points',round(pts('B',JB(res[n]),JBr),1), 'J=%.3e'%JB(res[n]))
