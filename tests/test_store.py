import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from bot.store import FREE_PER_DAY, Store  # noqa: E402

U = 424242


class StoreTests(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix=".sqlite3")
        os.close(fd)
        self.store = Store(self.db_path)

    def tearDown(self):
        self.store.close()
        os.unlink(self.db_path)

    def test_free_tier_allows_three_then_blocks(self):
        for _ in range(FREE_PER_DAY):
            self.assertEqual(self.store.consume(U), "free")
        self.assertIsNone(self.store.consume(U))
        self.assertEqual(self.store.quota_status(U)["free_left"], 0)

    def test_free_tier_resets_next_day(self):
        for _ in range(FREE_PER_DAY):
            self.store.consume(U)
        self.assertIsNone(self.store.consume(U))
        # Pretend the stored date is yesterday -> get_user rolls the day over.
        self.store.db.execute(
            "UPDATE users SET free_date='2000-01-01' WHERE user_id=?", (U,)
        )
        self.store.db.commit()
        self.assertEqual(self.store.consume(U), "free")

    def test_power_pack_credits_and_priority(self):
        self.assertTrue(self.store.credit_pack(U, "power", "charge-1"))
        q = self.store.quota_status(U)
        self.assertEqual(q["power_credits"], 100)
        # Power credits are spent before the free tier.
        self.assertEqual(self.store.consume(U), "power")
        self.assertEqual(self.store.quota_status(U)["power_credits"], 99)
        self.assertEqual(self.store.quota_status(U)["free_left"], FREE_PER_DAY)

    def test_day_pass_unlimited(self):
        self.assertTrue(self.store.credit_pack(U, "daypass", "charge-2"))
        self.assertTrue(self.store.quota_status(U)["day_pass_active"])
        for _ in range(FREE_PER_DAY + 5):
            self.assertEqual(self.store.consume(U), "daypass")
        self.assertEqual(self.store.quota_status(U)["free_left"], FREE_PER_DAY)

    def test_duplicate_payment_never_credits_twice(self):
        self.assertTrue(self.store.credit_pack(U, "power", "charge-dup"))
        self.assertFalse(self.store.credit_pack(U, "power", "charge-dup"))
        self.assertEqual(self.store.quota_status(U)["power_credits"], 100)
        self.assertEqual(self.store.payment_count(), 1)

    def test_two_distinct_payments_stack(self):
        self.store.credit_pack(U, "power", "c-a")
        self.store.credit_pack(U, "power", "c-b")
        self.assertEqual(self.store.quota_status(U)["power_credits"], 200)
        self.assertEqual(self.store.payment_count(), 2)

    def test_refund_restores_quota(self):
        mode = self.store.consume(U)
        self.assertEqual(mode, "free")
        self.store.refund(U, mode)
        self.assertEqual(self.store.quota_status(U)["free_left"], FREE_PER_DAY)


if __name__ == "__main__":
    unittest.main(verbosity=2)
