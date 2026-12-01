import json
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from funding_dashboard.publication import publish_dashboard
if __name__=='__main__':
    result=publish_dashboard(json.loads((ROOT/'funding_data.json').read_text()),ROOT)
    print(f"Published {len(result['pairs'])} on-demand histories and a { (ROOT/'funding_summary.json').stat().st_size:,}-byte index")
