# SYNTHETIC flaky fixture (NFR-04): simulates a ~20% intermittent race when the trigger line is present.
import random
import sys

text = open(sys.argv[1], encoding="utf-8").read()
if "EVENT_RETRY_RACE: shard=7" in text and random.random() < 0.2:
    raise RuntimeError("worker pool race on shard 7")
