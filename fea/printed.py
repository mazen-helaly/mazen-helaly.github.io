import numpy as np, json, sys
from solid import *
E,nu=2050.,.38; L,Lf=200.,191.
SEC={'ibeam':lambda h:ibeam(14,20,2.0,1.5,h),'tallbox':lambda h:box(12,20,1.37,h),'tube':lambda h:tube(18,1.55,int(48/h*1.2)//4*4),'blade':lambda h:rect(4,20,h),'squarebox':lambda h:box(14,14,1.61,h),'solid':lambda h:rect(8.944,8.944,h)}
def run(name,h=2.,nx=48):
    p,q=SEC[name](h); m=Model(extrude(p,q,np.linspace(0,Lf,nx+1)),E,nu); A=m.rigid(0,(0,0,0)); B=m.rigid(Lf,(L,0,0)); d,R=B; G=np.linalg.inv(R.T@R); out=[]
    for f in ([0,0,-1.,0,0,0],[0,0,0,-1.,0,0]):
        F=np.zeros(m.b.N); F[d]=R@G@np.array(f,float); u,pl=m.solve(F,[A,B],given={0:np.zeros(6)}); out.append((u,pl[1]))
    return m,out
if __name__=='__main__':
    P=.5*9.81; res={}; geo={}
    for n in SEC:
        r=[]
        for h,nx in ((2.,48),(1.2,80)):
            m,o=run(n,h,nx); r.append((-o[0][1][2]*P,np.degrees(-o[1][1][3]*P*30),m.b.N))
        s=[m.stress(u) for u,_ in o]; y=m.m.p[1]; vm0=mises(s[0]*P); vm1=mises(s[0]*P+s[1]*P*30); clear=(m.m.p[0]>12)&(m.m.p[0]<180)
        res[n]=dict(dip=r[1][0],twist=r[1][1],dip_c=r[0][0],twist_c=r[0][1],dofs=r[1][2],bend=float(vm0[clear].max()),both=float(vm1[clear].max()),root=float(vm0.max())); print(n,{k:round(float(v),3) for k,v in res[n].items()})
    json.dump(res,open('printed.json','w'),default=float,indent=1)
