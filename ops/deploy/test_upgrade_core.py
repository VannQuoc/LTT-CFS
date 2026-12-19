import copy
from contextlib import redirect_stderr
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from upgrade_core import (UpgradeError, compare, desired_specs, interpolate, main,
                          read_bootstrap, secret_mapping, upgrade)

ROOT = Path(__file__).resolve().parents[2]


def service(env=(), secrets=()):
    return {"Spec": {"TaskTemplate": {"ContainerSpec": {
        "Image": "unchanged@sha256:old", "Env": list(env), "Secrets": [
            {"SecretName": source, "File": {"Name": target}} for source, target in secrets
        ],
    }}}}


class Docker:
    def __init__(self, services, secrets=()):
        self.services = copy.deepcopy(services)
        self.secrets = set(secrets)
        self.updates = []

    def __call__(self, *args):
        if args[:2] == ("service", "ls"):
            return "\n".join(self.services)
        if args[:2] == ("service", "inspect"):
            return json.dumps([self.services[args[2]]])
        if args[:2] == ("secret", "ls"):
            return "\n".join(self.secrets)
        if args[:2] == ("service", "update"):
            self.updates.append(args)
            container = self.services[args[-1]]["Spec"]["TaskTemplate"]["ContainerSpec"]
            for flag, value in zip(args[3:-1:2], args[4:-1:2]):
                if flag == "--env-add":
                    container["Env"].append(value)
                elif flag == "--secret-add":
                    spec = dict(part.split("=", 1) for part in value.split(","))
                    container["Secrets"].append({"SecretName": spec["source"], "File": {"Name": spec["target"]}})
                else:
                    raise AssertionError(flag)
            return ""
        raise AssertionError(args)


class UpgradeCoreTest(unittest.TestCase):
    def desired(self):
        environment = read_bootstrap(ROOT / "ops/env/production.env", {})
        environment = read_bootstrap(ROOT / "ops/env/profile-m.env", environment)
        environment["OPERATOR_ID"] = "00000000-0000-4000-8000-000000000001"
        return desired_specs([ROOT / "ops/stack/docker-stack.yml", ROOT / "ops/stack/content.yml"], environment)

    def test_real_stack_inherits_env_and_resolves_secrets_and_profile(self):
        wanted = self.desired()
        self.assertEqual(set(wanted), {"sample", "settings", "identity", "gateway", "web", "content"})
        self.assertEqual(wanted["settings"]["env"]["SERVICE_SIGNING_KEY_FILE"], "/run/secrets/settings_signing_key")
        self.assertEqual(wanted["settings"]["env"]["APP_ENV"], "production")
        self.assertEqual(wanted["settings"]["env"]["DB_POOL_MAX"], "4")
        self.assertIn({"source": "settings_signing_key", "target": "settings_signing_key"}, wanted["settings"]["secrets"])
        for key in ("CAMPUS_ORIGIN", "MODERATION_ORIGIN", "NOTIFICATION_ORIGIN", "MEDIA_ORIGIN"):
            self.assertTrue(wanted["gateway"]["env"][key].startswith("http://"))
        self.assertEqual(wanted["content"]["env"]["CONTENT_MODERATION_RELEASE_ENABLED"], "true")
        self.assertEqual(wanted["content"]["secrets"][0], {"source": "content_database_url", "target": "database_url"})
        self.assertNotIn("REVOCATION_DURABLE", wanted["gateway"]["env"])
        for key in ("CAMPUS_ENABLED", "MESSAGING_ENABLED", "MEDIA_ERASURE_ENABLED"):
            self.assertNotIn(key, wanted["identity"]["env"])

    def test_checks_and_updates_once_without_changing_current_env_or_image(self):
        wanted = {"settings": {"env": {"A": "private-new", "B": "expected"},
                               "secrets": [{"source": "settings_signing_key", "target": "signer"}]}}
        fake = Docker({"ltt_settings": service(["B=private-current", "EXTRA=kept"])}, {"settings_signing_key"})
        lines = []
        self.assertEqual(upgrade(wanted, True, fake, lines.append), 1)
        self.assertEqual(fake.updates, [])
        self.assertEqual(upgrade(wanted, False, fake, lines.append), 0)
        self.assertEqual(len(fake.updates), 1)
        self.assertIn("--detach=false", fake.updates[0])
        self.assertNotIn("--image", fake.updates[0])
        container = fake.services["ltt_settings"]["Spec"]["TaskTemplate"]["ContainerSpec"]
        self.assertEqual(container["Env"], ["B=private-current", "EXTRA=kept", "A=private-new"])
        self.assertEqual(container["Image"], "unchanged@sha256:old")
        self.assertEqual(upgrade(wanted, False, fake, lines.append), 0)
        self.assertEqual(upgrade(wanted, True, fake, lines.append), 0)
        self.assertEqual(len(fake.updates), 1)
        self.assertNotIn("private-", "\n".join(lines))

    def test_preflights_all_secrets_before_any_mutation(self):
        wanted = {
            "settings": {"env": {"MISSING": "value"}, "secrets": []},
            "identity": {"env": {}, "secrets": [{"source": "erasure_ledger_app_key", "target": "ledger"}]},
        }
        fake = Docker({"ltt_settings": service(), "ltt_identity": service()})
        lines = []
        self.assertEqual(upgrade(wanted, False, fake, lines.append), 1)
        self.assertEqual(fake.updates, [])
        self.assertIn("provision-erasure-ledger", "\n".join(lines))
        self.assertIn("erasure_ledger_app_key", "\n".join(lines))

    def test_refuses_conflicting_secret_target_and_skips_absent_service(self):
        wanted = {"settings": {"env": {}, "secrets": [{"source": "new", "target": "signer"}]}}
        fake = Docker({"ltt_settings": service([], [("old", "signer")])}, {"new"})
        self.assertEqual(upgrade(wanted, False, fake, lambda _: None), 1)
        self.assertEqual(fake.updates, [])
        self.assertEqual(upgrade(wanted, False, Docker({}), lambda _: None), 0)

    def test_production_identity_needs_full_ledger_even_when_existing_values_are_empty(self):
        wanted = self.desired()["identity"]
        current = service([f"{key}={value}" for key, value in wanted["env"].items()],
                          [(s["source"], s["target"]) for s in wanted["secrets"]])
        self.assertEqual(compare(wanted, current)["problems"], [])
        current["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"] = [
            item if not item.startswith("ERASURE_LEDGER_BUCKET=") else "ERASURE_LEDGER_BUCKET="
            for item in current["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"]
        ]
        self.assertIn("ERASURE_LEDGER_BUCKET", compare(wanted, current)["problems"])
        del current["Spec"]["TaskTemplate"]["ContainerSpec"]["Secrets"][-4:]
        current["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"] = [
            item if not item.startswith("ERASURE_LEDGER_APP_KEY_FILE=") else "ERASURE_LEDGER_APP_KEY_FILE=/bad/file"
            for item in current["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"]
        ]
        self.assertIn("ERASURE_LEDGER_APP_KEY_FILE", compare(wanted, current)["problems"])

    def test_interpolation_and_bootstrap_are_data_only(self):
        self.assertEqual(interpolate("${A:-one}/${B:-two}/$$HOME/${A}", {"A": ""}), "one/two/$HOME/")
        self.assertEqual(interpolate("${A-fallback}", {"A": ""}), "")
        with self.assertRaisesRegex(UpgradeError, "MISSING"):
            interpolate("${MISSING:?required}", {})
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "bootstrap.env"
            path.write_text("OPERATOR_ID='local'\nERASURE_LEDGER_BUCKET=local-bucket\nUNUSED=$(never-execute)\n")
            values = read_bootstrap(path, {"OPERATOR_ID": "old"})
            self.assertEqual(values["OPERATOR_ID"], "local")
            self.assertEqual(values["UNUSED"], "$(never-execute)")
            path.write_text("A=1\nA=2\n")
            with self.assertRaises(UpgradeError):
                read_bootstrap(path, {})

    def test_secret_permissions_and_safe_cli_errors(self):
        self.assertEqual(secret_mapping("", ["      - source: sample", "        target: db", "        uid: '1000'", "        mode: 0400"]),
                         [{"source": "sample", "target": "db", "uid": "1000", "mode": "0400"}])
        output = io.StringIO()
        with patch("sys.argv", ["upgrade_core", "--stack", "missing.yml", "--bootstrap", "missing.env"]), redirect_stderr(output):
            self.assertEqual(main(), 1)
        self.assertNotIn("Traceback", output.getvalue())


if __name__ == "__main__":
    unittest.main()
