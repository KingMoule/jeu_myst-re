"""Where a Claude Code session's tokens went, by agent, in relative list prices. Reads the local transcripts only.
python -I scripts/usage.py <session folder without .jsonl> [since, ISO]"""
import json,glob,os,sys,collections,datetime
root=sys.argv[1].replace('\\','/')
since=sys.argv[2] if len(sys.argv)>2 else ''
price={'opus':(4,20,.2),'fable':(8,40,.2),'sonnet':(2,10,.1),'haiku':(.1,.5,.01)}
def scan(p):
    seen={}; n=0; last=None; gaps=0; gapw=0
    for l in open(p,encoding='utf-8',errors='ignore'):
        if '"usage"' not in l: continue
        try: o=json.loads(l)
        except Exception: continue
        m=o.get('message') or {}; u=m.get('usage'); t=o.get('timestamp','')
        if not u or t<since: continue
        seen[m.get('id')]=(t,m.get('model',''),u)
    r=collections.Counter(); model=''
    for t,mo,u in sorted(seen.values(),key=lambda x:x[0]):
        cw=u.get('cache_creation_input_tokens',0); cr=u.get('cache_read_input_tokens',0); i=u.get('input_tokens',0); o=u.get('output_tokens',0)
        k=next((k for k in price if k in mo),None)
        if not k: continue
        model=k; a,b,c=price[k]
        cc=u.get('cache_creation') or {}; h1=cc.get('ephemeral_1h_input_tokens',0); m5=cw-h1
        r['turns']+=1; r['cw']+=cw; r['cr']+=cr; r['in']+=i; r['out']+=o; r['h1']+=h1
        r['$cw']+=(m5*1.25+h1*2)*a/1e6; r['$cr']+=cr*c/1e6; r['$in']+=i*a/1e6; r['$out']+=o*b/1e6
        T=datetime.datetime.fromisoformat(t.replace('Z','+00:00'))
        if last and (T-last).total_seconds()>300 and cw>30000 and cr<cw: r['cold']+=1; r['coldtok']+=cw
        last=T; r['max']=max(r['max'],cw+cr+i)
    return model,r
rows=[]
files=[(root+'.jsonl','MAIN')]+[(p,'') for p in glob.glob(root+'/subagents/**/*.jsonl',recursive=True)]
for p,l in files:
    if not os.path.exists(p): continue
    mo,r=scan(p)
    if not r['turns']: continue
    meta=p[:-6]+'.meta.json'; typ=l
    if os.path.exists(meta):
        d=json.load(open(meta,encoding='utf-8')); typ=d.get('agentType','?')+' | '+str(d.get('description',''))[:44]
    rows.append((sum(r[k] for k in('$cw','$cr','$in','$out')),mo,typ,r))
rows.sort(key=lambda x:-x[0]); tot=sum(x[0] for x in rows)
print('files',len(rows),'relative total %.0f'%tot)
agg=collections.Counter(); bt=collections.Counter(); bn=collections.Counter()
for c,mo,ty,r in rows:
    for k in('$cw','$cr','$in','$out','coldtok','cw','cold'): agg[k]+=r[k]
    g=(ty.split(' |')[0],mo); bt[g]+=c; bn[g]+=1
print({k:round(v,1) for k,v in agg.items()})
for g,c in bt.most_common(18): print('%5.1f%% %3d %s'%(100*c/tot,bn[g],g))
print('--- top')
for c,mo,ty,r in rows[:18]: print('%5.1f%% %-6s turns %4d peak %6dk cold %2d/%5dk out %4dk  %s'%(100*c/tot,mo,r['turns'],r['max']/1e3,r['cold'],r['coldtok']/1e3,r['out']/1e3,ty))
