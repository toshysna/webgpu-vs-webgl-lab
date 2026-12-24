"""Generate the four self-contained GLB test scenes. Needs numpy."""
import json, struct, pathlib
import numpy as np
from numpy import sin,cos,pi
OUT = pathlib.Path(__file__).resolve().parents[1]/'public/models'
OUT.mkdir(exist_ok=True)
def unit(v):
    return v / np.maximum(1e-10,np.linalg.norm(v,axis=-1,keepdims=True))
def xyz(x,y,z):
    return np.stack(np.broadcast_arrays(x,y,z),-1)
def surface(p,n,mat,col=None,wrap=True):
    k,m=p.shape[:2]
    base=np.arange(k*m).reshape(k,m)
    a=base if wrap else base[:-1]
    b=(a+m)%(k*m)
    c=np.roll(b,-1,1)
    d=np.roll(a,-1,1)
    indices=np.stack([a,b,d,d,b,c],-1).reshape(-1,3)
    v=p.reshape(-1,3); norm=n.reshape(-1,3)
    A,B,C=v[indices].transpose(1,0,2)
    if (np.cross(B-A,C-A)*norm[indices[:,0]]).sum()<0: indices=indices[:,::-1]
    return v,norm,indices,mat,None if col is None else np.broadcast_to(col,p.shape).reshape(-1,3)
def write(name,items):
    chunks=bytearray()
    g={'asset':{'version':'2.0','generator':'Dual-Canvas Lab'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'meshes':[{'primitives':[]}],'materials':[], 'bufferViews':[],'accessors':[]}
    def store(a,t,dtype,ctype):
        data=np.ascontiguousarray(a,dtype=dtype)
        view={'buffer':0,'byteOffset':len(chunks),'byteLength':data.nbytes}
        acc={'bufferView':len(g['bufferViews']),'type':t,'count':len(data),'componentType':ctype}
        if t=='VEC3' and ctype==5126: acc.update(min=data.min(0).tolist(),max=data.max(0).tolist())
        if ctype==5121: acc.update(normalized=True)
        chunks.extend(data.tobytes());chunks.extend(b'\0'*(-len(chunks)%4))
        g['bufferViews'].append(view);g['accessors'].append(acc)
        return len(g['accessors'])-1
    mats=[]
    for p,n,idx,mat,col in items:
        if mat not in mats:
            g['materials'].append({'pbrMetallicRoughness':{'baseColorFactor':[*mat[:3],1],'metallicFactor':mat[3],'roughnessFactor':mat[4]}})
            mats.append(mat)
        att={'POSITION':store(p,'VEC3','<f4',5126),'NORMAL':store(n,'VEC3','<f4',5126)}
        if col is not None: att['COLOR_0']=store(np.round(col.clip(0,1)*255),'VEC3','u1',5121)
        ix=store(idx.flatten(),'SCALAR',*(['<u2',5123] if len(p)<65536 else ['<u4',5125]))
        g['meshes'][0]['primitives'].append({'attributes':att,'indices':ix,'material':mats.index(mat)})
    g['buffers']=[{'byteLength':len(chunks)}]
    j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
    content=struct.pack('<4sIIII',b'glTF',2,len(j)+len(chunks)+28,len(j),0x4e4f534a)+j+struct.pack('<II',len(chunks),0x004e4942)+chunks
    (OUT/(name+'.glb')).write_bytes(content)
    print(name,len(content),'bytes',sum(len(o[2]) for o in items),'triangles')
blue=(.032,.176,.73,.86,.165)
silver=(.67,.76,.9,.82,.22)
pearl=(.84,.89,.97,.18,.27)
gold=(.96,.28,.044,.66,.28)
black=(.011,.023,.046,.64,.2)
def knot():
    def path(t):
        return xyz(sin(t)+2*sin(2*t),2*cos(2*t)-cos(t),1.11*sin(3*t))
    steps=168
    ts=np.linspace(0,2*pi,5001);ps=path(ts)
    d=np.cumsum([0,*np.linalg.norm(np.diff(ps,axis=0),axis=-1)])
    u=np.array([0,.09,.16,.28,.72,.84,.91])
    t=np.interp((np.arange(steps)[:,None]+u).ravel()/steps*d[-1],d,ts)[:,None]
    center=path(t)
    tangent=unit(path(t+.0001)-path(t-.0001))
    X=unit(np.cross(tangent,[0,0,1]));Y=np.cross(X,tangent)
    a=np.arange(48)*(2*pi/48)
    N=cos(a)[...,None]*X+sin(a)[...,None]*Y
    def repeat(v):return np.tile(v,steps)[:,None,None]
    P=center+N*repeat([.63,.661,.668,.67,.67,.668,.661])
    normal=unit(N+tangent*repeat([0,-1.2,-.26,-.025,.025,.26,1.2]))
    # Ambient occlusion from other sections of the same tubular path
    occ=np.zeros(P.shape[:2])
    for c in ps[::35]:
        diff=c-P
        dist2=np.sum(diff*diff,-1)
        occ+=np.maximum(0,(diff*N).sum(-1))*np.exp(-.32*dist2)/dist2
    shade=np.exp(-.52*occ[...,None])*repeat([.115,.58,.9,1,1,.9,.58])
    return surface(P,normal,blue,shade)
write('trefoil',[knot()])
def ball(pos,scale,mat,m=36,k=22,power=1):
    a=np.arange(m)*2*pi/m; b=np.linspace(-pi/2,pi/2,k+1)[:,None]
    q=xyz(cos(b)*sin(a),sin(b),cos(b)*cos(a))
    p=np.sign(q)*abs(q)**power
    n=unit(np.sign(q)*abs(q)**(2-power)/scale)
    return surface(pos+p*scale,n,mat,wrap=False)
def torus(R,r,pos,mat,axis=1,m=64,k=16):
    t=np.arange(m)[:,None]*2*pi/m; a=np.arange(k)*2*pi/k
    n=xyz(cos(t)*cos(a),sin(a),sin(t)*cos(a)); c=xyz(R*cos(t),0,R*sin(t))
    return surface(pos+np.swapaxes(c+r*n,-1,-1)[...,[0,2,1] if axis==2 else [0,1,2]], n[...,[0,2,1] if axis==2 else [0,1,2]],mat)
bot=[ball([0,.45,0],[1.17,.92,.88],pearl,72,48,.67),
    ball([0,.42,.55],[1.04,.71,.46],black,72,48,.65),
    ball([0,-.8,0],[.82,.73,.68],pearl,48,32,.8),
    torus(.55,.103,[0,-.37,0],black),torus(.45,.084,[0,-1.32,0],blue),
    ball([0,-.78,.62],[.27,.15,.07],blue,32,14,.55)]
for s in [-1,1]:
    bot.extend([ball([s*.405,.44,1],[.113,.245,.044],(.018,.73,1.,.04,.3)),
        ball([s*1.14,.42,0],[.24,.48,.5],black),ball([s*1.28,.42,0],[.19,.37,.38],blue),
        ball([s*1.01,-.89,0],[.235,.47,.353],silver),ball([s*1.02,-.92,.1],[.253,.436,.33],blue),
        ball([s*.37,-1.52,.1],[.305,.24,.455],black,32,16,.68)])
bot.extend([ball([.68,1.39,0],[.037,.33,.037],silver),ball([.68,1.735,0],[.144]*3,gold)])
write('orbit',bot)
# A densely tessellated periodic wave
u=np.arange(512)[:,None]*2*pi/512;v=np.arange(160)*2*pi/160
def wave(u,v):
    r=.49+.058*cos(32*v+25*u)+.09*sin(8*v-14*u)
    return xyz((1.1+r*cos(v))*cos(u),.42*sin(4*u)+r*sin(v),(1.1+r*cos(v))*sin(u))
p=wave(u,v)
write('wave',[surface(p,unit(np.cross(wave(u,v+.0001)-p,wave(u+.0001,v)-p)),gold)])
write('matrix',[ball([x,y,z],[.405]*3,[silver,blue,gold,pearl][(x+y+z)%4],14,10,.5) for x in range(-2,3) for y in range(-2,3) for z in range(-2,3)])
