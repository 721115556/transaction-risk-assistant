import unittest
from pathlib import Path

from risk import LARGE, NIGHT, evaluate, screen


class ScreeningTests(unittest.TestCase):
    def test_boundaries(self):
        for time, amount, expected in [
            ("00:00", "0", [NIGHT]), ("04:59", "10000", [NIGHT]),
            ("05:00", "10000.00", []), ("14:20", "10000.01", [LARGE]),
            ("3", "37924.27", [NIGHT, LARGE]),
        ]:
            with self.subTest(time=time, amount=amount):
                self.assertEqual(evaluate(time, amount)["rules"], expected)

    def test_course_sample(self):
        result = screen((Path(__file__).resolve().parents[1] / "data/transactions.csv").read_bytes())
        self.assertEqual((result["total"], len(result["rows"])), (1060, 15))
        self.assertEqual(result["counts"], {NIGHT: 15, LARGE: 15})
        self.assertEqual(result["rows"][0]["id"], "T0007")

    def test_ignores_reference_labels(self):
        raw = b"amount,txn_id,is_fraud,txn_hour\n100,T1,1,12\n11000,T2,0,12"
        result = screen(raw)
        self.assertEqual([row["id"] for row in result["rows"]], ["T2"])

    def test_invalid_rows_are_rejected(self):
        for line in ["X,24,0", "X,4:60,1", "X,5,NaN", "X,4,-2", "X,4,1.001",
                     "X,4,1\nX,5,2", "X,5", ",4,900"]:
            with self.subTest(line=line), self.assertRaises(ValueError):
                screen(("txn_id,txn_hour,amount\n" + line).encode())

    def test_no_flags_and_bom(self):
        result = screen("txn_id,txn_hour,amount\n演示,5,10000".encode("utf-8-sig"))
        self.assertEqual((result["total"], result["rows"]), (1, []))


if __name__ == "__main__":
    unittest.main()
