"""Offline checks of the request format and failure states; no network access."""
import io
import json
import unittest
from unittest.mock import patch
from uuid import uuid4

import app


class ModelTests(unittest.TestCase):
    def setUp(self):
        self.evidence = app.evaluate("03:00", "37924.27")

    @patch.dict("os.environ", {}, clear=True)
    @patch("app.urlopen")
    def test_missing_key_makes_no_request(self, send):
        with self.assertRaisesRegex(app.ModelError, "DEEPSEEK_API_KEY"):
            app.explain(self.evidence)
        send.assert_not_called()

    @patch.dict("os.environ", {"DEEPSEEK_API_KEY": uuid4().hex})
    @patch("app.urlopen")
    def test_success_contract(self, send):
        reply = {"choices": [{"finish_reason": "stop", "message": {"content": "测试响应"}}]}
        send.return_value = io.BytesIO(json.dumps(reply).encode())
        result = app.explain(self.evidence)
        self.assertEqual(result, {"text": "测试响应", "model": app.MODEL})
        req = send.call_args.args[0]
        self.assertEqual(req.full_url, "https://api.deepseek.com/chat/completions")
        body = json.loads(req.data)
        self.assertEqual(json.loads(body["messages"][1]["content"]), self.evidence)
        self.assertEqual(set(self.evidence), {"time", "amount", "rules"})

    @patch.dict("os.environ", {"DEEPSEEK_API_KEY": uuid4().hex})
    @patch("app.urlopen")
    def test_incomplete_model_output(self, send):
        reply = {"choices": [{"finish_reason": "length", "message": {"content": "截断"}}]}
        send.return_value = io.BytesIO(json.dumps(reply).encode())
        with self.assertRaisesRegex(app.ModelError, "完整解释"):
            app.explain(self.evidence)
