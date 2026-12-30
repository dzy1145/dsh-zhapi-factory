"""Module paths for local tests. No DSH profile or user's workspace is opened."""
import os
import sys
import tempfile
from pathlib import Path

runtime = Path(__file__).resolve().parents[1] / "runtime"
sandbox = tempfile.TemporaryDirectory(prefix="zhapi-offline-")
os.environ["ZHAPI_ROOT"] = sandbox.name
sys.path.insert(0, str(runtime))
