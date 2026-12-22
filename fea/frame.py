"""Bed frame, whole-frame FEA. 3D Euler-Bernoulli beam elements, N mm MPa.
Final design: one central beam 125x75x5 RHS, rim 50x50x2.5 SHS (foot rail 50x50x4), leg crossmember 75x50x4 on two feet."""
import numpy as np, json, sys
E=200e3; G=80e3
def rhs(b,d,t):  # b wide (y), d tall (z), corner radius 2t outside, t inside
    n=1600; y=(np.arange(n)+.5)/n*b-b/2; z=(np.arange(n)+.5)/n*d-d/2; Y,Z=np.meshgrid(y,z)
    def inside(b,d,r): qx=np.maximum(np.abs(Y)-(b/2-r),0); qy=np.maximum(np.abs(Z)-(d/2-r),0); return (np.abs(Y)<b/2)&(np.abs(Z)<d/2)&(qx**2+qy**2<=r*r)
    m=inside(b,d,2*t)&~inside(b-2*t,d-2*t,t); dA=b*d/n/n
    rm=1.5*t; Am=(b-t)*(d-t)-(4-np.pi)*rm**2; pm=2*(b+d-2*t)-(8-2*np.pi)*rm
    return dict(b=b,d=d,t=t,A=m.sum()*dA,Iy=(Z[m]**2).sum()*dA,Iz=(Y[m]**2).sum()*dA,J=4*Am**2*t/pm,Am=Am)
def plate(b,d): a,c=max(b,d),min(b,d); return dict(b=b,d=d,t=min(b,d)/2,A=b*d,Iy=b*d**3/12,Iz=d*b**3/12,J=a*c**3*(1/3-.21*c/a),Am=b*d/2)
RIM=rhs(50,50,2.5); FOOT=rhs(50,50,4.0); SP=rhs(75,125,5.0); LEG=rhs(75,50,4.0); TAB=plate(160,8)
STIFF=dict(b=1,d=1,t=1,A=1e6,Iy=1e9,Iz=1e9,J=1e9,Am=1)
class M:
    def __init__(s): s.n=[]; s.key={}; s.e=[]
    def node(s,p):
        k=tuple(np.round(p,3)); 
        if k not in s.key: s.key[k]=len(s.n); s.n.append(np.array(p,float))
        return s.key[k]
    def line(s,a,b,sec,up,name,h=25,stops=()):  # split at stops (fractions of position along the line)
        a=np.array(a,float); b=np.array(b,float); L=np.linalg.norm(b-a)
        t=sorted({0.,1.,*[np.dot(np.array(q,float)-a,b-a)/L**2 for q in stops]}); ids=[]
        for t0,t1 in zip(t,t[1:]):
            k=max(1,round((t1-t0)*L/h))
            for j in range(k): s.e.append((s.node(a+(b-a)*(t0+(t1-t0)*j/k)),s.node(a+(b-a)*(t0+(t1-t0)*(j+1)/k)),sec,np.array(up,float),name))
def ke(L,s):
    A,Iy,Iz,J=s['A'],s['Iy'],s['Iz'],s['J']; k=np.zeros((12,12))
    def add(i,j,v): k[np.ix_(i,j)]+=v
    k[np.ix_([0,6],[0,6])]+=E*A/L*np.array([[1,-1],[-1,1]]); k[np.ix_([3,9],[3,9])]+=G*J/L*np.array([[1,-1],[-1,1]])
    for I,ix,sg in ((Iz,[1,5,7,11],1),(Iy,[2,4,8,10],-1)):
        c=E*I/L**3; m=c*np.array([[12,6*L*sg,-12,6*L*sg],[6*L*sg,4*L*L,-6*L*sg,2*L*L],[-12,-6*L*sg,12,-6*L*sg],[6*L*sg,2*L*L,-6*L*sg,4*L*L]]); k[np.ix_(ix,ix)]+=m
    return k
def rot(a,b,up):
    x=(b-a)/np.linalg.norm(b-a); y=np.cross(up,x); y/=np.linalg.norm(y); z=np.cross(x,y); return np.array([x,y,z])
MID=590; HALF=360; TABS=(230,950)  # beam centreline, half the width of the leg, wall tabs
def build(sp=SP,leg=1100,h=25):
    m=M(); zc=265-25; zs=235-sp['d']/2; zl=235-sp['d']-LEG['d']/2; Z=[0,0,1]
    c1=(2125-52,1155,zc); c2=(2125,1155-52,zc)  # corner set back to about R125
    m.line((25,25,zc),(25,1155,zc),RIM,Z,'head rail',h,[(25,y,zc) for y in (*TABS,MID)])
    m.line((25,25,zc),(2125,25,zc),RIM,Z,'wall-side rail',h); m.line((25,1155,zc),c1,RIM,Z,'open-side rail',h); m.line(c1,c2,FOOT,Z,'corner',20,[(2125-26,1155-26,zc)]); m.line(c2,(2125,25,zc),FOOT,Z,'foot rail',h,[(2125,MID,zc)])
    m.line((50,MID,zs),(2100,MID,zs),sp,Z,'central beam',h,[(leg,MID,zs),(100,MID,zs)])
    m.line((25,MID,zc),(50,MID,zs),STIFF,Z,'link',999); m.line((2100,MID,zs),(2125,MID,zc),STIFF,Z,'link',999); m.line((leg,MID,zs),(leg,MID,zl),STIFF,[1,0,0],'link',999)
    m.line((leg,MID-HALF,zl),(leg,MID+HALF,zl),LEG,Z,'crossmember',h,[(leg,MID,zl)])
    for y in TABS: m.line((25,y,zc),(4,y,215),STIFF,Z,'link',999); m.line((4,y,215),(4,y,165),TAB,[1,0,0],'tab',12.5)
    return m,dict(leg=leg,zs=zs,zl=zl,corner=(2099,1129,zc))
def solve(m,info,P,at=None,verbose=True):
    import scipy.sparse as S, pypardiso
    N=len(m.n); I=[];J=[];V=[]; el=[]
    for a,b,s,up,nm in m.e:
        pa,pb=m.n[a],m.n[b]; L=np.linalg.norm(pb-pa); R=rot(pa,pb,up); T=np.kron(np.eye(4),R); k=T.T@ke(L,s)@T; d=np.r_[a*6+np.arange(6),b*6+np.arange(6)]
        I.append(np.repeat(d,12));J.append(np.tile(d,12));V.append(k.ravel()); el.append((L,R,d))
    K=S.csr_matrix((np.concatenate(V),(np.concatenate(I),np.concatenate(J))),shape=(6*N,6*N))
    F=np.zeros(6*N); F[m.node(at or info['corner'])*6+2]=-P
    tab=[m.node((4,y,165)) for y in TABS]; feet=[m.node((100,MID,info['zs']))]; legs=[m.node((info['leg'],MID+q*HALF,info['zl'])) for q in (-1,1)]
    pts=feet+legs; on=[True]*len(pts)  # feet can push but not pull
    for it in range(12):
        fix=[n*6+k for n in tab for k in (0,1,2,3,5)]+[n*6+2 for n,o in zip(pts,on) if o]
        free=np.setdiff1d(np.arange(6*N),fix); u=np.zeros(6*N); u[free]=pypardiso.spsolve(K[free][:,free].tocsr(),F[free]); r=K@u-F; ch=False
        for i,n in enumerate(pts):
            if on[i] and r[n*6+2]<-1e-6: on[i]=False; ch=True
            if not on[i] and u[n*6+2]<-1e-9: on[i]=True; ch=True
        if not ch: break
    c=m.node((2125,MID,240)); out=dict(corner_dip=-u[m.node(info['corner'])*6+2],beam_end=-u[c*6+2],beam_twist=u[c*6+3],legs=[r[n*6+2] for n in legs],feet=[r[n*6+2] for n in feet],wall=[r[n*6+2] for n in tab],wall_x=[r[n*6] for n in tab])
    # section forces, then the worst stress round the wall of each element end
    peak={}; st=[]
    for (a,b,s,up,nm),(L,R,d) in zip(m.e,el):
        f=ke(L,s)@np.kron(np.eye(4),R)@u[d]; st.append(f)
        if nm=='link': continue
        for sgn,q in ((-1,f[:6]),(1,f[6:])):
            v=vm(s,sgn*q); peak[nm]=max(peak.get(nm,0),v.max())
    out['peak']={k:round(float(v),1) for k,v in peak.items()}
    return u,st,out
def ring(s,k=6):  # points round the outside of a section
    b,d=s['b'],s['d']; t=np.arange(k)/k; o=[]
    for (y0,z0),(y1,z1) in (((-1,-1),(1,-1)),((1,-1),(1,1)),((1,1),(-1,1)),((-1,1),(-1,-1))): o+= [((y0+(y1-y0)*q)*b/2,(z0+(z1-z0)*q)*d/2) for q in t]
    return np.array(o)
def vm(s,q,k=6):
    N,Vy,Vz,T,My,Mz=q; p=ring(s,k); y,z=p.T; sx=N/s['A']+My*z/s['Iy']-Mz*y/s['Iz']
    tau=abs(T)/(2*s['Am']*s['t'])+np.where(np.abs(y)>=s['b']/2-1e-6,abs(Vz)/(2*s['d']*s['t'])*np.clip(1.5*(1-(2*z/s['d'])**2)+.6,0,1.5),0)+np.where(np.abs(z)>=s['d']/2-1e-6,abs(Vy)/(2*s['b']*s['t']),0)
    return np.sqrt(sx**2+3*tau**2)
def hand(P=150*9.81):
    """The same corner load by hand, with no help from the side rails."""
    a,b,c=1000,999,539  # leg to head foot, overhang to the load, beam to the load sideways
    return dict(bend=P*b*b*(a+b)/(3*E*SP['Iy']),twist=P*c*b/(G*SP['J'])*c,rail=P*c**3/(3*E*FOOT['Iy']),s_beam=P*b*62.5/SP['Iy'],s_rail=P*c*25/FOOT['Iy'],leg=P*(a+b)/a,wall=P*b/a)
def mass(m): return sum(np.linalg.norm(m.n[b]-m.n[a])*s['A'] for a,b,s,_,nm in m.e if nm!='link')*7.85e-6
if __name__=='__main__':
    P=150*9.81
    for h in (50,25,12.5):
        m,i=build(h=h); u,st,o=solve(m,i,P); print(h,len(m.n),json.dumps(o,default=float))
    print('mass kg',round(mass(m),1)); q=hand(); print('hand',{k:round(v,2) for k,v in q.items()},'dip',round(q['bend']+q['twist']+q['rail'],2))
    for y in (590,): m,i=build(); u,st,o=solve(m,i,P,at=(2125,y,240)); print('middle of the foot',round(o['corner_dip'],2),round(o['beam_end'],2),o['peak'])
