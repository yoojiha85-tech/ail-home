import json,sys
o=json.load(open(sys.argv[1]))
c=o.get('content',o)
out={}
for sh in c['sheets']:
    t=sh['properties']['title']; rows=[]; bgs=[]
    for d in sh.get('data',[]):
        for rd in d.get('rowData',[]):
            vals=rd.get('values',[])
            rows.append([v.get('formattedValue','') for v in vals])
            bg=None
            if vals:
                b=vals[min(2,len(vals)-1)].get('effectiveFormat',{}).get('backgroundColor')
                if b and b!={'red':1,'green':1,'blue':1}: bg=b
            bgs.append(bg)
    out[t]={'values':rows,'bg':bgs}
    print(t,len(rows))
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False)
