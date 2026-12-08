import struct,sys,json
def load(path):
    d=open(path,'rb').read()
    n=struct.unpack('>i',d[:4])[0]; types=list(d[4:4+n]); p=4+n; names=[]
    for i in range(n):
        l=struct.unpack('>H',d[p:p+2])[0]; names.append(d[p+2:p+2+l].decode()); p+=2+l
    rows=[]
    while p<len(d):
        r={}
        for t,nm in zip(types,names):
            if t==0: r[nm]=struct.unpack('>i',d[p:p+4])[0]; p+=4
            elif t==1: r[nm]=struct.unpack('>q',d[p:p+8])[0]; p+=8
            elif t==2:
                l=struct.unpack('>H',d[p:p+2])[0]; r[nm]=d[p+2:p+2+l].decode('utf8','replace'); p+=2+l
            else: raise Exception('type %d'%t)
        rows.append(r)
    return names,rows
if __name__=='__main__':
    names,rows=load(sys.argv[1]); print(len(rows)); 
    for r in rows[:int(sys.argv[2]) if len(sys.argv)>2 else 200]: print({k:r[k] for k in names[:int(sys.argv[3]) if len(sys.argv)>3 else 99]})

def dump(names_types, rows):
    names,types=names_types
    out=[struct.pack('>i',len(names)),bytes(types)]
    for nm in names:
        b=nm.encode(); out.append(struct.pack('>H',len(b))+b)
    for r in rows:
        for t,nm in zip(types,names):
            v=r[nm]
            if t==0: out.append(struct.pack('>i',v))
            elif t==1: out.append(struct.pack('>q',v))
            else:
                b=v.encode('utf8'); out.append(struct.pack('>H',len(b))+b)
    return b''.join(out)

def load_full(path_or_bytes):
    d=open(path_or_bytes,'rb').read() if isinstance(path_or_bytes,str) else path_or_bytes
    n=struct.unpack('>i',d[:4])[0]; types=list(d[4:4+n])
    import tempfile
    names,rows=_load_bytes(d)
    return (names,types),rows

def _load_bytes(d):
    n=struct.unpack('>i',d[:4])[0]; types=list(d[4:4+n]); p=4+n; names=[]
    for i in range(n):
        l=struct.unpack('>H',d[p:p+2])[0]; names.append(d[p+2:p+2+l].decode()); p+=2+l
    rows=[]
    while p<len(d):
        r={}
        for t,nm in zip(types,names):
            if t==0: r[nm]=struct.unpack('>i',d[p:p+4])[0]; p+=4
            elif t==1: r[nm]=struct.unpack('>q',d[p:p+8])[0]; p+=8
            elif t==2:
                l=struct.unpack('>H',d[p:p+2])[0]; r[nm]=d[p+2:p+2+l].decode('utf8'); p+=2+l
            else: raise Exception('type %d'%t)
        rows.append(r)
    return names,rows
