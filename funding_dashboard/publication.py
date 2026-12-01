"""Small initial index + immutable, on-demand histories. Full legacy JSON stays available."""
import hashlib
import json
import re
from pathlib import Path
from .persistence import write_json


def publish_dashboard(data, root):
    root=Path(root)
    index_path=root/'funding_summary.json'
    try:
        previous=json.loads(index_path.read_text())
    except (FileNotFoundError,ValueError):
        previous={}
    keep={p.get('history',{}).get('file') for p in previous.get('pairs',{}).values()}
    summary={**data,'schemaVersion':2,'pairs':{}}
    folder=root/'data/funding-history'
    folder.mkdir(parents=True,exist_ok=True)
    for key,pair in data.get('pairs',{}).items():
        payload={'schemaVersion':1,'key':key,'rows':pair.get('rows',[])}
        digest=hashlib.sha256(json.dumps(payload,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()
        filename=digest+'.json'
        path=folder/filename
        if not path.exists():
            write_json(path,payload)
        keep.add(filename)
        summary['pairs'][key]={k:v for k,v in pair.items() if k!='rows'}
        summary['pairs'][key]['history']={'file':filename,'count':len(payload['rows'])}
    # Publish the index only after every referenced immutable history exists.
    write_json(index_path,summary)
    # Keep the previous index generation too, for in-flight clients/CDN caches.
    for path in folder.glob('*.json'):
        if re.fullmatch(r'[a-f0-9]{64}\.json',path.name) and path.name not in keep:
            path.unlink()
    return summary
