import sys
from rich.console import Console

Console(force_terminal=False).print(open(sys.argv[1], encoding="utf-8").read())
