import numpy as np, json, gzip, base64, sys
from frame import *
from pathlib import Path
OUT=str(Path(__file__).parent.parent/'static'/'models')+'/'
def pack(name,head,arrays):
    """arrays: name -> float array; saved as int16 with one scale each"""
    buf=b'';head['a']={}
    for k,a in arrays.items():
        a=np.asarray(a); 
        if a.dtype.kind in 'iu': d=a.astype('<u2').tobytes(); head['a'][k]=dict(o=len(buf),n=int(a.size),t='u')
        else: s=float(np.abs(a).max())/32700 or 1.; d=np.round(a/s).astype('<i2').tobytes(); head['a'][k]=dict(o=len(buf),n=int(a.size),s=s)
        buf+=d
    h=json.dumps(head,separators=(',',':')).encode(); h+=b' '*((4-(4+len(h))%4)%4); z=gzip.compress(np.array([len(h)],'<u4').tobytes()+h+buf,9)
    open(OUT+name+'.js','w').write('// Results from the FEA run (see fea/). Packed as int16, gzipped, base64.\nexport default "'+base64.b64encode(z).decode()+'";\n'); print(name,len(z)//1024,'KB zipped')
P=150*9.81
def rings(m,u,st,k=3):
    """Skin the beam elements: a rectangle of points at every node, sharing points along straight runs."""
    ends={}; 
    for a,b,s,up,nm in m.e:
        if nm in('head rail','wall-side rail','open-side rail','corner','foot rail'): d=(m.n[b]-m.n[a])/np.linalg.norm(m.n[b]-m.n[a]); ends.setdefault(a,[]).append((nm,d)); ends.setdefault(b,[]).append((nm,-d))
    V=[];D=[];S=[];T=[];last=None
    def ring(node,s,R,q,dirn,start):
        p=ring_pts(s,k); o=(R[1][None]*p[:,:1]+R[2][None]*p[:,1:]); x=R[0]
        oth=[d for n,d in ends.get(node,[]) if abs(np.dot(d,x))<.999]
        if dirn=='rim' and oth: n=(x+oth[0]) if not start else (x-oth[0]); o=o-np.outer(o@n/(x@n),x)
        if dirn=='cross': o=o+x*(-25 if start else 25)
        U=u[node*6:node*6+6]; V.append(m.n[node]+o); D.append(U[:3]+np.cross(U[3:],o)); S.append(vm(s,q,k)); return len(V)-1
    N=len(ring_pts(SP,k)); prev=None
    for (a,b,s,up,nm),f in zip(m.e,st):
        if nm=='link': prev=None; continue
        R=rot(m.n[a],m.n[b],up); kind='rim' if nm in('head rail','wall-side rail','open-side rail','corner','foot rail') else 'cross' if nm=='crossmember' else ''
        rimnode=lambda n:n if any(abs(np.dot(d,R[0]))<.999 for _,d in ends.get(n,[])) else -1
        if prev and prev[0]==a and prev[1]==nm and np.allclose(prev[2],R): i0=prev[3]; S[i0]=np.maximum(S[i0],vm(s,-f[:6],k))
        else: i0=ring(a,s,R,-f[:6],kind if (kind!='cross' or not prev or prev[1]!=nm) else '',True)
        isend= not any(x[0]==b and x[4]==nm for x in m.e) if kind=='cross' else True
        i1=ring(b,s,R,f[6:],kind if isend else '',False); prev=(b,nm,R,i1)
        for j in range(N): p,q=j,(j+1)%N; T+= [i0*N+p,i0*N+q,i1*N+q, i0*N+p,i1*N+q,i1*N+p]
        if nm=='corner' and False: pass
    return np.concatenate(V),np.concatenate(D),np.concatenate(S),np.array(T)
ring_pts=ring
def bed():
    m,i=build(h=36); u,st,o=solve(m,i,P); V,D,S,T=rings(m,u,st)
    head=dict(leg=i['leg'],d=SP['d'],dip=round(o['corner_dip'],2),peak=round(max(o['peak'].values()),1),where=max(o['peak'],key=o['peak'].get),legs=[round(x) for x in o['legs']],wall=round(-sum(o['wall'])),parts=o['peak'],corner=[*map(float,i['corner'])],cd=[float(x) for x in u[m.node(i['corner'])*6:][:3]])
    print(len(V),'pts',head); pack('fea-bed',head,dict(p=V.ravel(),d=D.ravel(),s=S.ravel(),t=T)); return head
def beams():
    import printed as pr; from solid import mises
    r=json.load(open('printed.json')); head=dict(beams=[]); arr={}
    for n in pr.SEC:
        M,o=pr.run(n,2.4 if n!='blade' else 2.,40); s=[M.stress(u) for u,_ in o]; p=M.m.p; q=M.surface(); f=p[:,q]  # 3,nf,4
        # drop faces nobody can see: the ones lining a hollow section, away from its open end
        cen=f.mean(2); a,b=f[:,:,1]-f[:,:,0],f[:,:,3]-f[:,:,0]
        e=np.unique(M.m.t[:,:]); 
        inside=np.zeros(q.shape[0],bool)
        if n in('tallbox','squarebox'): t=1.37 if n=='tallbox' else 1.61; w,d=(12,20) if n=='tallbox' else (14,14); inside=(np.abs(cen[1])<=w/2-t+1e-6)&(np.abs(cen[2])<=d/2-t+1e-6)
        if n=='tube': inside=np.hypot(cen[1],cen[2])<8.2
        q=q[~(inside&(cen[0]<150))]; use,inv=np.unique(q,return_inverse=True); q=inv.reshape(q.shape); X=p[:,use]
        # order each quad round its edge
        for j in range(len(q)):
            c=X[:,q[j]]; m0=c.mean(1); nrm=np.cross(c[:,1]-c[:,0],c[:,2]-c[:,0]); e1=c[:,0]-m0; e2=np.cross(nrm,e1); q[j]=q[j][np.argsort(np.arctan2((c-m0[:,None]).T@e2/np.linalg.norm(e2),(c-m0[:,None]).T@e1/np.linalg.norm(e1)))]
        T=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]).ravel(); k=n
        U=[M.corner_u(u)[:,use].T for u,_ in o]; Sg=[x[:,use].T for x in s]
        N=9.81*.5; head['beams'].append(dict(id=n,**{a:round(float(r[n][a]),3) for a in('dip','twist','bend','both')},tip=[[*map(float,o[c][1][:3])]+[*map(float,o[c][1][3:])] for c in (0,1)]))
        arr.update({k+'p':X.T.ravel(),k+'t':T,k+'u0':U[0].ravel(),k+'u1':U[1].ravel(),k+'s0':Sg[0].ravel(),k+'s1':Sg[1].ravel()}); print(n,X.shape[1],len(T)//3)
    pack('fea-beams',head,arr)
if __name__=='__main__':
    if 'bed' in sys.argv: bed()
    if 'beams' in sys.argv: beams()
