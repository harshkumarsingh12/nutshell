import sys
import tomlkit
tomlkit.parse(open(sys.argv[1], encoding="utf-8").read())
