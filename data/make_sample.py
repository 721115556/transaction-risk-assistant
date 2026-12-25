"""Rebuild the 100 fictional transactions shown in the design example."""
import csv
from pathlib import Path
from random import Random


def write_sample(destination):
    rng = Random(20261225)
    night = {7, 23, 31, 44, 56, 62, 74, 83, 95}
    large = {7, 18, 31, 50, 74, 88}
    with destination.open("w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow(["txn_id", "txn_hour", "amount"])
        for index in range(1, 101):
            hour = rng.randrange(5) if index in night else rng.randrange(5, 24)
            time = f"{hour:02}:{rng.randrange(60):02}"
            cents = rng.randrange(1000001, 4000000) if index in large else rng.randrange(50, 1000001)
            if index == 7:
                time, cents = "03:00", 3792427
            if index == 18:
                time, cents = "14:20", 1860000
            out.writerow([f"T{index:03}", time, f"{cents // 100}.{cents % 100:02}"])


if __name__ == "__main__":
    write_sample(Path(__file__).with_name("transactions.csv"))
