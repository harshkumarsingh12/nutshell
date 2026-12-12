import sys
import markdown
markdown.markdown(open(sys.argv[1], encoding="utf-8").read(), extensions=["markdown.extensions.toc", "markdown.extensions.attr_list"])
