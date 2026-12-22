"""Solid FEA for straight thin-walled beams: 20-node hexahedra (scikit-fem), PARDISO solve, N mm MPa."""
import numpy as np, scipy.sparse as S, pypardiso
from skfem import MeshHex, Basis, ElementVector, ElementHexS2, BilinearForm
from skfem.helpers import ddot, sym_grad, eye, trace
def quads(ys,zs,keep):
    pts={};q=[]
    def nid(i,j): return pts.setdefault((i,j),len(pts))
    for i in range(len(ys)-1):
        for j in range(len(zs)-1):
            if keep((ys[i]+ys[i+1])/2,(zs[j]+zs[j+1])/2): q.append([nid(i,j),nid(i+1,j),nid(i+1,j+1),nid(i,j+1)])
    return np.array([(ys[i],zs[j]) for i,j in pts]),np.array(q)
def grid(bps,h): o=[bps[0]]; [o.extend(np.linspace(a,b,max(1,round((b-a)/h))+1)[1:]) for a,b in zip(bps,bps[1:])]; return np.array(o)
def box(b,d,t,h): return quads(grid([-b/2,-b/2+t,b/2-t,b/2],h),grid([-d/2,-d/2+t,d/2-t,d/2],h),lambda y,z:abs(y)>b/2-t or abs(z)>d/2-t)
def ibeam(b,d,tf,tw,h): return quads(grid([-b/2,-tw/2,tw/2,b/2],h),grid([-d/2,-d/2+tf,d/2-tf,d/2],h),lambda y,z:abs(z)>d/2-tf or abs(y)<tw/2)
def rect(b,d,h): return quads(grid([-b/2,b/2],h),grid([-d/2,d/2],h),lambda y,z:True)
def tube(D,t,n=32):
    a=np.arange(n)/n*2*np.pi; p=np.concatenate([np.c_[r*np.cos(a),r*np.sin(a)] for r in (D/2-t,D/2)]); return p,np.array([[i,n+i,n+(i+1)%n,(i+1)%n] for i in range(n)])
def extrude(p,q,xs):
    n=len(p); P=np.concatenate([np.c_[np.full(n,x),p] for x in xs]).T; T=np.concatenate([np.c_[q+n*k,q+n*(k+1)] for k in range(len(xs)-1)])
    # scikit-fem hex order from (bottom 0123, top 4567)
    T=T[:,[0,1,3,4,2,5,7,6]]; m=MeshHex(P,T.T); return m
class Model:
    def __init__(s,mesh,E,nu):
        s.m=mesh; s.el=ElementVector(ElementHexS2()); s.b=Basis(mesh,s.el,intorder=4); lam=E*nu/((1+nu)*(1-2*nu)); mu=E/(2*(1+nu)); s.lam,s.mu=lam,mu
        @BilinearForm
        def a(u,v,w): e=sym_grad(u); return lam*trace(e)*trace(sym_grad(v))+2*mu*ddot(e,sym_grad(v))
        s.K=a.assemble(s.b).tocsr(); s.X=s.b.doflocs
        s.comp=np.empty(s.b.N,int); 
        for k in range(3): s.comp[np.concatenate([s.b.nodal_dofs[k],s.b.edge_dofs[k]])]=k
    def rigid(s,x0,c):  # dofs on the plane x=x0 follow a rigid plate with 6 freedoms about point c
        d=np.where(np.abs(s.X[0]-x0)<1e-6)[0]; r=s.X[:,d]-np.array(c)[:,None]; R=np.zeros((len(d),6)); k=s.comp[d]; R[np.arange(len(d)),k]=1
        # u = u0 + th x r
        cr=np.array([[0*r[0],r[2],-r[1]],[-r[2],0*r[0],r[0]],[r[1],-r[0],0*r[0]]]); R[:,3:]=np.array([cr[k[j],:,j] for j in range(len(d))]); return d,R
    def solve(s,F,plates,fixed=(),given={}):  # plates: list of (dofs,R); returns u and plate freedoms. given: plate index -> 6 values
        N=s.b.N; pl=np.concatenate([p[0] for p in plates]) if plates else np.array([],int); fixed=np.setdiff1d(np.array(fixed,int),pl); free=np.setdiff1d(np.arange(N),np.concatenate([pl,fixed])); nf=len(free)
        blocks=[S.csr_matrix((np.ones(nf),(free,np.arange(nf))),shape=(N,nf))]+[S.csr_matrix((R.ravel(),(np.repeat(d,6),np.tile(np.arange(6),len(d)))),shape=(N,6)) for d,R in plates]
        T=S.hstack(blocks).tocsr(); Kr=(T.T@s.K@T).tocsr(); nr=Kr.shape[0]; q=np.zeros(nr); known=np.zeros(nr,bool)
        for i,v in given.items(): q[nf+6*i:nf+6*i+6]=v; known[nf+6*i:nf+6*i+6]=True
        Fr=T.T@F-Kr@q; k=~known; A=Kr[k][:,k].tocsr(); A.sort_indices(); sol=pypardiso.spsolve(A,Fr[k] if Fr.ndim==1 else np.asarray(Fr[k])); q[k]=sol; return T@q,q[nf:].reshape(-1,6)
    def stress(s,u):  # nodal-average stress at mesh corners: xx yy zz xy yz xz
        X=s.m.refdom.p.astype(float); bb=Basis(s.m,s.el,quadrature=(X,np.ones(X.shape[1]))); g=bb.interpolate(u).grad; e=.5*(g+np.swapaxes(g,0,1)); tr=e[0,0]+e[1,1]+e[2,2]
        sig=np.array([s.lam*tr+2*s.mu*e[0,0],s.lam*tr+2*s.mu*e[1,1],s.lam*tr+2*s.mu*e[2,2],2*s.mu*e[0,1],2*s.mu*e[1,2],2*s.mu*e[0,2]]); n=s.m.p.shape[1]; c=np.bincount(s.m.t.T.ravel(),minlength=n); return np.array([np.bincount(s.m.t.T.ravel(),a.ravel(),n)/c for a in sig])
    def corner_u(s,u): return u[s.b.nodal_dofs]
    def surface(s):  # outside quads
        f=s.m.boundary_facets(); return s.m.facets[:,f].T
def mises(s): return np.sqrt(.5*((s[0]-s[1])**2+(s[1]-s[2])**2+(s[2]-s[0])**2)+3*(s[3]**2+s[4]**2+s[5]**2))
if __name__=='__main__':
    # check against a known answer: steel box cantilever, tip load and tip torque
    p,q=box(50,75,3,10); b,d,t=50,75,3; m=Model(extrude(p,q,np.linspace(0,1000,81)),200e3,.3); print(m.b.N,'dofs')
    A=m.rigid(0,(0,0,0)); B=m.rigid(1000,(1000,0,0)); F=np.zeros(m.b.N); I=(b*d**3-(b-2*t)*(d-2*t)**3)/12
    # load goes on the end plate
    N=m.b.N
    def tipload(f6):
        d6,R=B; # spread so that R^T F = f6
        Fv=np.zeros(N); Fv[d6]=R@np.linalg.solve(R.T@R,np.array(f6,float)); return Fv
    u,pl=m.solve(tipload([0,0,-1000,0,0,0]),[A,B],given={0:np.zeros(6)}); print('dip FEA',-pl[1][2],'beam',1000*1e9/(3*200e3*I),'+shear',1000*1000/(2*d*t*200e3/2.6))
    s=m.stress(u); mid=np.abs(m.m.p[0]-500)<1e-6; print('stress mid FEA',s[0][mid].max(),'beam',1000*500*37.5/I)
    u,pl=m.solve(tipload([0,0,0,1e5,0,0]),[A,B],given={0:np.zeros(6)}); Am=47*72; J=4*Am**2*t/(2*(47+72)); print('twist',pl[1][3],'Bredt',1e5*1000/(200e3/2.6*J))
