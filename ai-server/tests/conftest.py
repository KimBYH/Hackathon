import sys
from pathlib import Path

# ai-server 폴더의 main.py, schemas.py 등을 import할 수 있게 한다.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
