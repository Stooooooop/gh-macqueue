"""Run the real CLI with a pseudo-terminal and a local-only GitHub CLI stand-in.

On macOS/Linux: python3 tests/terminal-retry.py
No credentials are inherited. The only executable on the test PATH is the stub.
"""
import json
import os
from pathlib import Path
import pty
import select
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

CLI = Path(__file__).resolve().parents[1] / 'macqueue.mjs'
NODE = shutil.which('node')
RUN_URL = 'https://github.com/example/fixture/actions/runs/42'
JOB = 'repos/example/fixture/actions/jobs/501/rerun'

# Dynamic dates keep the synthetic first attempt inside the 30-day retry window.
STUB = r'''
import datetime, json, sys
args = sys.argv[1:]
assert args[:4] == ['api','--hostname','github.com','--method']
method, path = args[4:6]
with open("requests.jsonl", "a") as log:
    print(json.dumps([method, path]), file=log)
sha = "a" * 40
repo = {"full_name":"example/fixture"}
if method == "POST":
    assert args[6:] == ["--silent"]
    sys.exit(0)
assert method == "GET"
if path == "repos/example/fixture/actions/runs/42":
    now = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=20)
    value = dict(id=42, event="push", head_sha=sha, head_branch="main", name="Tests",
                 run_attempt=1, status="completed", conclusion="failure", repository=repo,
                 head_repository=repo, created_at=now.isoformat())
elif path == "repos/example/fixture/actions/runs/42/jobs?filter=all&per_page=100&page=1":
    value = dict(total_count=1, jobs=[dict(
        id=501, run_id=42, run_attempt=1, name="Swift tests", labels=["macos-15"],
        runner_id=0, steps=[], status="completed", conclusion="cancelled",
        check_run_url="https://api.github.com/repos/example/fixture/check-runs/601")])
elif path == "repos/example/fixture/check-runs/601/annotations?per_page=100":
    value = [{"message":"The job was not acquired by Runner of type hosted even after multiple attempts."}]
elif path == "repos/example/fixture/git/ref/heads/main":
    value = {"ref":"refs/heads/main", "object":{"sha":sha}}
elif path == "repos/example/fixture/git/matching-refs/tags/main":
    value = []
else:
    raise ValueError(path)
print(json.dumps(value))
'''


class RetryTerminal(unittest.TestCase):
    def execute_isolated(self, answer):
        self.assertIsNotNone(NODE)
        with tempfile.TemporaryDirectory() as work:
            stub = Path(work) / "gh"
            stub.write_text("#!" + sys.executable + "\n" + STUB, encoding="utf-8")
            stub.chmod(0o700)
            # No gh binary, account config, proxy, token, or user environment.
            env = {"PATH":work, "HOME":work, "LANG":"en_US.UTF-8"}
            master, slave = pty.openpty()
            try:
                with subprocess.Popen([NODE, str(CLI), "rescue", RUN_URL, "--execute"],
                        stdin=slave, stdout=slave, stderr=slave, cwd=work, env=env) as cli:
                    output = b""
                    deadline = time.monotonic() + 25
                    try:
                        while b"example/fixture#501" not in output or b" > " not in output:
                            if cli.poll() is not None or time.monotonic() >= deadline:
                                self.fail("No confirmation prompt: " + output.decode(errors="replace"))
                            if select.select([master], [], [], 0.2)[0]:
                                output += os.read(master, 4096)
                        before = (Path(work) / "requests.jsonl").read_text()
                        self.assertNotIn('"POST"', before)
                        os.write(master, (answer + "\r").encode())
                        deadline = time.monotonic() + 10
                        while cli.poll() is None:
                            if time.monotonic() >= deadline:
                                self.fail("Timeout after reply: " + repr(output[-600:]))
                            if select.select([master], [], [], 0.1)[0]:
                                output += os.read(master, 4096)
                        result = cli.returncode
                    finally:
                        if cli.poll() is None:
                            cli.kill()
                rows = [json.loads(line) for line in (Path(work) / "requests.jsonl").read_text().splitlines()]
                return result, rows, len(before.splitlines())
            finally:
                os.close(master)
                os.close(slave)

    def test_wrong_confirmation_never_submits(self):
        code, rows, _ = self.execute_isolated("example/fixture#502")
        self.assertNotEqual(code, 0)
        self.assertFalse(any(method == "POST" for method, _ in rows))

    def test_correct_confirmation_rechecks_and_posts_exactly_once(self):
        code, rows, before = self.execute_isolated("example/fixture#501")
        self.assertEqual(code, 0)
        self.assertIn(["GET", "repos/example/fixture/git/ref/heads/main"], rows[before:])
        self.assertEqual([path for method, path in rows if method == "POST"], [JOB])
        self.assertEqual(rows[-1], ["POST", JOB])


if __name__ == "__main__":
    unittest.main(verbosity=2)
