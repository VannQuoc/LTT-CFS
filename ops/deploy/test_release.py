import copy
from contextlib import contextmanager, redirect_stdout
import io
import json
import os
from pathlib import Path
import tempfile
import shutil
import stat
import unittest
from unittest.mock import Mock, call, patch
import uuid

from release import APPS, EMPTY, IMAGES, Deployment, Refused, Repository, RolloutFailed, Swarm, main, run, validate

REGISTRY = "ghcr.io/example/repo"


@contextmanager
def temporary_directory():
    # Python 3.12 on Windows creates mode-0700 directories with a restricted
    # ACL. An ordinary directory inherits the permissions of the test root.
    path = Path(os.environ.get("LTT_TEST_TEMP", tempfile.gettempdir())) / f"ltt-test-{uuid.uuid4()}"
    path.mkdir()
    try:
        yield path
    finally:
        def remove_readonly(func, filename, error):
            if os.name != "nt" or not isinstance(error, PermissionError):
                raise error
            os.chmod(filename, stat.S_IWRITE)
            func(filename)

        shutil.rmtree(path, onexc=remove_readonly)


def manifest(digit):
    return {
        "source_commit": "a" * 40,
        "images": {name: f"{REGISTRY}-{name}@sha256:" + (digit if name != "postgres" else "f") * 64
                   for name in IMAGES},
        "source_schema": dict.fromkeys(APPS, "1" * 64),
        "target_schema": dict.fromkeys(APPS, "1" * 64),
        "migrations": [],
    }


def release(tag, digit):
    return {"tag": tag, "oid": digit * 40, "manifest": manifest(digit)}


class SignedManifestTest(unittest.TestCase):
    def test_requires_stateless_digests_without_database_schema(self):
        data = manifest("2")
        self.assertEqual(validate(data, REGISTRY), data)
        without_realtime = copy.deepcopy(data)
        del without_realtime["images"]["realtime"]
        self.assertEqual(validate(without_realtime, REGISTRY), without_realtime)
        invalid = copy.deepcopy(data)
        invalid["target_schema"]["realtime"] = "1" * 64
        with self.assertRaisesRegex(Refused, "Invalid schema fingerprints"):
            validate(invalid, REGISTRY)
        for service in ("gateway", "web"):
            with self.subTest(service=service):
                incomplete = copy.deepcopy(data)
                del incomplete["images"][service]
                with self.assertRaisesRegex(Refused, "image inventory"):
                    validate(incomplete, REGISTRY)

    def test_optional_services_match_their_own_schema_inventory(self):
        for absent in ((), ("messaging",), ("campus",), ("media",), ("notification",), ("moderation",),
                       ("community",), ("content",),
                       ("content", "community", "moderation", "notification", "media", "campus", "messaging")):
            with self.subTest(absent=absent):
                data = manifest("2")
                for service in absent:
                    for field in ("images", "source_schema", "target_schema"):
                        del data[field][service]
                self.assertEqual(validate(data, REGISTRY), data)
                for service in absent:
                    data["target_schema"][service] = EMPTY
                    with self.assertRaisesRegex(Refused, "schema fingerprints"):
                        validate(data, REGISTRY)
                    del data["target_schema"][service]

    def test_verify_can_return_the_verified_tag_object_without_changing_manifest_output(self):
        oid = "1" * 40
        approved = {"oid": oid, "manifest": manifest("2")}
        for flags, expected in [([], json.dumps(approved["manifest"])), (["--print-oid"], oid)]:
            with (
                self.subTest(flags=flags),
                patch("sys.argv", ["release.py", "verify", "v0.0.2", *flags]),
                patch("release.Path.lstat", return_value=Mock(st_mode=stat.S_IFREG | 0o644, st_uid=0)),
                patch("release.Repository") as repository,
                patch("release.Deployment"),
                redirect_stdout(io.StringIO()) as output,
            ):
                repo = repository.return_value
                repo.tags.return_value = [("v0.0.2", oid)]
                repo.verified.return_value = approved
                main()
                repo.verified.assert_called_once_with("v0.0.2", oid)
                self.assertEqual(output.getvalue().strip(), expected)

    def test_signature_and_repository(self):
        with temporary_directory() as path:
            repo = Repository(path, path / "allowed_signers", REGISTRY)
            repo.git("init", "-b", "main")
            repo.git("config", "user.name", "LTT")
            repo.git("config", "user.email", "test@example.invalid")
            repo.git("commit", "--allow-empty", "-m", "source")
            source = repo.git("rev-parse", "HEAD")
            key = path / "signing"
            run("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key))
            repo.git("config", "gpg.format", "ssh")
            repo.git("config", "user.signingkey", str(key))
            repo.signers.write_text("test@example.invalid " + key.with_suffix(".pub").read_text())
            manifests = path / "ops/releases"
            manifests.mkdir(parents=True)
            data = dict(manifest("2"), source_commit=source)
            for tag in ("v0.0.1", "v0.0.2"):
                (manifests / f"{tag}.json").write_text(json.dumps(data))
            repo.git("add", "ops/releases")
            repo.git("commit", "-m", "manifests")
            repo.git("update-ref", "refs/remotes/origin/main", "HEAD")
            repo.git("tag", "-a", "-m", "unsigned", "v0.0.1")
            repo.git("tag", "-s", "-m", "signed", "v0.0.2")
            unsigned = repo.git("rev-parse", "v0.0.1")
            signed = repo.git("rev-parse", "v0.0.2")
            with self.assertRaisesRegex(Refused, "signature"):
                repo.verified("v0.0.1", unsigned)
            self.assertEqual(repo.verified("v0.0.2", signed)["manifest"], data)
            with self.assertRaisesRegex(Refused, "signed tag name"):
                repo.verified("v0.0.1", signed)
            repo.signers.write_text("")
            with self.assertRaisesRegex(Refused, "untrusted"):
                repo.verified("v0.0.2", signed)

    def test_rejects_mutable_tag_and_foreign_digest(self):
        for image in ("ghcr.io/example/repo-sample:latest", "ghcr.io/other/sample@sha256:" + "f" * 64):
            with self.subTest(image=image):
                data = manifest("2")
                data["images"]["sample"] = image
                with self.assertRaisesRegex(Refused, "Unapproved"):
                    validate(data, REGISTRY)


class DeploymentTest(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(temporary_directory())
        self.state = folder / "state.json"
        self.old = release("v1.0.0", "2")
        self.new = release("v1.0.1", "3")
        self.swarm = Mock(spec=Swarm)
        self.images = copy.deepcopy(self.old["manifest"]["images"])
        self.swarm.image.side_effect = self.images.__getitem__
        self.swarm.schema.return_value = "1" * 64
        self.swarm.update.side_effect = self.images.__setitem__
        self.deploy = Deployment(self.state, self.swarm)
        self.deploy.seed(self.old)
        self.swarm.reset_mock()

    def test_schema_mismatch_precedes_pull_and_mutation(self):
        self.swarm.schema.return_value = "0" * 64
        with self.assertRaisesRegex(Refused, "schema mismatch"):
            self.deploy.apply(self.new)
        self.swarm.pull.assert_not_called()
        self.swarm.migrate.assert_not_called()
        self.swarm.update.assert_not_called()

    def test_unknown_digest_fails_before_first_service(self):
        self.swarm.pull.side_effect = Refused("Unable to pull approved digest")
        with self.assertRaisesRegex(Refused, "Unable to pull"):
            self.deploy.apply(self.new)
        self.swarm.update.assert_not_called()
        self.assertNotIn("pending", Deployment(self.state, self.swarm).state)

    def test_capacity_failure_keeps_partial_release_for_retry(self):
        def update(name, image):
            if name == "settings":
                raise Refused("insufficient RAM")
            self.images[name] = image
        self.swarm.update.side_effect = update
        with self.assertRaisesRegex(Refused, "insufficient RAM"):
            self.deploy.apply(self.new)
        self.assertEqual(self.images["sample"], self.new["manifest"]["images"]["sample"])
        self.assertEqual(self.images["settings"], self.old["manifest"]["images"]["settings"])
        self.swarm.update.side_effect = self.images.__setitem__
        deploy = Deployment(self.state, self.swarm)
        deploy.apply(self.new)
        self.assertEqual(deploy.state["active"], self.new)

    def test_smoke_failure_restores_all_old_digests_and_consumes_tag(self):
        self.swarm.smoke.side_effect = [Refused("probe failed"), None]
        with self.assertRaisesRegex(Refused, "previous release was restored"):
            self.deploy.apply(self.new)
        self.assertEqual(self.images, self.old["manifest"]["images"])
        self.assertEqual(self.deploy.state["active"], self.old)
        self.assertNotIn("pending", Deployment(self.state, self.swarm).state)
        with self.assertRaisesRegex(Refused, "already consumed"):
            self.deploy.apply(self.new)

    def test_late_readiness_failure_restores_earlier_service(self):
        def update(name, image):
            if name == "settings" and image == self.new["manifest"]["images"][name]:
                raise RolloutFailed("readiness failed")
            self.images[name] = image

        self.swarm.update.side_effect = update
        with self.assertRaisesRegex(Refused, "rollout failed and previous release was restored"):
            self.deploy.apply(self.new)
        self.assertEqual(self.images, self.old["manifest"]["images"])

    def test_retry_uses_migration_journal_and_no_apps_start_until_all_complete(self):
        schemas = dict.fromkeys(APPS, "1" * 64)
        self.swarm.schema.side_effect = schemas.__getitem__
        self.new["manifest"]["target_schema"] = dict.fromkeys(APPS, "4" * 64)
        self.new["manifest"]["migrations"] = list(APPS)

        def migrate(service, image, source, target):
            if service == APPS[-1]:
                raise Refused("migration interrupted")
            self.assertEqual((source, target), ("1" * 64, "4" * 64))
            schemas[service] = target

        self.swarm.migrate.side_effect = migrate
        with self.assertRaisesRegex(Refused, "interrupted"):
            self.deploy.apply(self.new)
        self.swarm.update.assert_not_called()
        # Simulate a crash after commit and before recording the final result.
        schemas[APPS[-1]] = "4" * 64
        self.swarm.migrate.reset_mock()
        Deployment(self.state, self.swarm).apply(self.new)
        self.swarm.migrate.assert_not_called()
        self.assertEqual(self.images, self.new["manifest"]["images"])

    def test_add_community_then_rollback_in_reverse_order(self):
        for data in (self.old["manifest"], self.new["manifest"]):
            del data["images"]["realtime"]
            for field in ("images", "source_schema", "target_schema"):
                del data[field]["moderation"]
                del data[field]["notification"]
                del data[field]["media"]
                del data[field]["campus"]
                del data[field]["messaging"]
        for field in ("images", "source_schema", "target_schema"):
            del self.old["manifest"][field]["community"]
        self.deploy.save()
        data = self.new["manifest"]
        data["source_schema"]["community"] = EMPTY
        data["migrations"] = ["community"]
        schemas = dict(data["source_schema"])
        self.swarm.schema.side_effect = schemas.__getitem__
        self.swarm.replicas.return_value = 0

        def migrate(service, image, source, target):
            self.assertEqual((service, image, source), ("community", data["images"]["community"], EMPTY))
            schemas[service] = target

        self.swarm.migrate.side_effect = migrate
        self.deploy.apply(self.new)
        self.swarm.reset_mock()
        self.deploy.rollback(manual=True)
        self.swarm.assert_has_calls([
            call.update("web", self.old["manifest"]["images"]["web"]),
            call.image("gateway"),
            call.pull(self.old["manifest"]["images"]["gateway"]),
            call.update("gateway", self.old["manifest"]["images"]["gateway"]),
            call.stop_community(),
            call.image("content"),
        ])
        self.swarm.stop_content.assert_not_called()
        self.swarm.migrate.assert_not_called()
        self.assertEqual(schemas["community"], data["target_schema"]["community"])

    def test_provision_stateless_realtime_and_rollback(self):
        del self.old["manifest"]["images"]["realtime"]
        self.deploy.save()
        self.swarm.replicas.return_value = 0
        self.deploy.apply(self.new)
        self.swarm.update.assert_any_call("realtime", self.new["manifest"]["images"]["realtime"])
        self.swarm.migrate.assert_not_called()
        self.deploy.rollback(manual=True)
        self.swarm.stop_realtime.assert_called_once_with()

    def test_preinstalled_community_requires_signed_digest_and_target_schema(self):
        for field in ("images", "source_schema", "target_schema"):
            del self.old["manifest"][field]["community"]
        self.deploy.save()
        data = self.new["manifest"]
        data["source_schema"]["community"] = EMPTY
        data["migrations"] = ["community"]
        self.swarm.replicas.return_value = 1
        with self.assertRaisesRegex(Refused, "provisioned digest"):
            self.deploy.apply(self.new)
        self.images["community"] = data["images"]["community"]
        self.swarm.schema.side_effect = data["source_schema"].__getitem__
        with self.assertRaisesRegex(Refused, "community: schema mismatch"):
            self.deploy.apply(self.new)
        self.swarm.schema.side_effect = data["target_schema"].__getitem__
        self.deploy.apply(self.new)
        self.swarm.migrate.assert_not_called()
        self.assertEqual(self.deploy.state["active"], self.new)

    def test_provision_community_schema_retries_after_migration(self):
        data = self.new["manifest"]
        data["source_schema"]["community"] = EMPTY
        schemas = dict(data["source_schema"])
        self.swarm.schema.side_effect = schemas.__getitem__

        def migrate(service, image, source, target, *, resources):
            self.assertEqual((service, image, source), ("community", data["images"]["community"], EMPTY))
            self.assertEqual(resources[0], "160M")
            schemas[service] = target

        self.swarm.migrate.side_effect = migrate
        self.deploy.provision_community_schema(self.new, "m")
        self.deploy.provision_community_schema(self.new, "m")
        self.swarm.migrate.assert_called_once()

    def test_legacy_signed_baseline_can_add_content_and_rollback_with_schema_intact(self):
        baseline = self.old["manifest"]
        for data in (baseline, self.new["manifest"]):
            for field in ("images", "source_schema", "target_schema"):
                del data[field]["community"]
        del baseline["images"]["content"]
        del baseline["source_schema"]["content"]
        del baseline["target_schema"]["content"]
        self.assertEqual(validate(baseline, REGISTRY), baseline)
        self.deploy.state["active"] = self.old
        self.deploy.save()
        candidate = self.new["manifest"]
        candidate["source_schema"]["content"] = EMPTY
        candidate["migrations"] = ["content"]
        actual = dict(candidate["source_schema"])
        self.images["content"] = candidate["images"]["content"]
        self.swarm.schema.side_effect = actual.__getitem__
        self.swarm.replicas.return_value = 0

        def migrate(service, image, source, target):
            self.assertEqual((service, image, source), ("content", self.images["content"], EMPTY))
            actual[service] = target

        self.swarm.migrate.side_effect = migrate
        self.deploy.apply(self.new)
        self.swarm.update.assert_any_call("content", candidate["images"]["content"])
        self.deploy.rollback(manual=True)
        self.swarm.stop_content.assert_called_once()
        self.assertEqual(actual["content"], candidate["target_schema"]["content"])
        self.assertEqual(self.deploy.state["active"], self.old)
        self.assertEqual(self.deploy.state["highest"], self.new["tag"])

    def test_provision_moderation_then_rollback_to_zero_replicas(self):
        for field in ("images", "source_schema", "target_schema"):
            del self.old["manifest"][field]["moderation"]
        self.deploy.save()
        data = self.new["manifest"]
        data["source_schema"]["moderation"] = EMPTY
        data["migrations"] = ["moderation"]
        schemas = dict(data["source_schema"])
        self.swarm.schema.side_effect = schemas.__getitem__
        self.swarm.replicas.return_value = 1

        def migrate(service, image, source, target, *, resources):
            self.assertEqual((service, image, source), ("moderation", data["images"]["moderation"], EMPTY))
            self.assertEqual(resources[0], "160M")
            schemas[service] = target

        self.swarm.migrate.side_effect = migrate
        self.deploy.provision_optional_schema("moderation", self.new, "m")
        self.deploy.provision_optional_schema("moderation", self.new, "m")
        with self.assertRaisesRegex(Refused, "moderation: provisioned digest"):
            self.deploy.apply(self.new)
        self.images["moderation"] = data["images"]["moderation"]
        self.deploy.apply(self.new)
        self.swarm.migrate.assert_called_once()

        swarm = Swarm(15, 180)
        with patch.object(swarm, "replicas", return_value=1), patch("release.run") as docker:
            self.swarm.stop_moderation.side_effect = swarm.stop_moderation
            self.deploy.rollback(manual=True)
            docker.assert_called_once_with("docker", "service", "scale", "--detach=false",
                                           "ltt_moderation=0", capture=False, timeout=180)
        self.swarm.stop_community.assert_not_called()
        self.swarm.stop_content.assert_not_called()
        self.assertEqual(schemas["moderation"], data["target_schema"]["moderation"])
        self.assertEqual(self.deploy.state["active"], self.old)
        self.assertEqual(self.deploy.state["highest"], self.new["tag"])


    def test_provision_notification_then_rollback_to_zero_replicas(self):
        for field in ("images", "source_schema", "target_schema"):
            del self.old["manifest"][field]["notification"]
        self.deploy.save()
        data = self.new["manifest"]
        data["source_schema"]["notification"] = EMPTY
        data["migrations"] = ["notification"]
        schemas = dict(data["source_schema"])
        self.swarm.schema.side_effect = schemas.__getitem__
        self.swarm.replicas.return_value = 1

        def migrate(service, image, source, target, *, resources):
            self.assertEqual((service, image, source), ("notification", data["images"]["notification"], EMPTY))
            self.assertEqual(resources[0], "160M")
            schemas[service] = target

        self.swarm.migrate.side_effect = migrate
        self.deploy.provision_optional_schema("notification", self.new, "m")
        self.deploy.provision_optional_schema("notification", self.new, "m")
        with self.assertRaisesRegex(Refused, "notification: provisioned digest"):
            self.deploy.apply(self.new)
        self.images["notification"] = data["images"]["notification"]
        self.deploy.apply(self.new)
        self.swarm.migrate.assert_called_once()

        swarm = Swarm(15, 180)
        with patch.object(swarm, "replicas", return_value=1), patch("release.run") as docker:
            self.swarm.stop_notification.side_effect = swarm.stop_notification
            self.deploy.rollback(manual=True)
            docker.assert_called_once_with("docker", "service", "scale", "--detach=false",
                                           "ltt_notification=0", capture=False, timeout=180)
        self.swarm.stop_community.assert_not_called()
        self.swarm.stop_content.assert_not_called()
        self.assertEqual(schemas["notification"], data["target_schema"]["notification"])
        self.assertEqual(self.deploy.state["active"], self.old)
        self.assertEqual(self.deploy.state["highest"], self.new["tag"])


class CapacityTest(unittest.TestCase):
    def setUp(self):
        self.swarm = Swarm(15, 1)
        self.swarm.inspect = Mock(return_value={"Spec": {
            "UpdateConfig": {"Order": "start-first"},
            "TaskTemplate": {"Resources": {"Limits": {"MemoryBytes": 100 * 1024}},
                             "ContainerSpec": {"Env": ["DB_POOL_MAX=4"]}},
        }})
        self.swarm.psql = Mock(return_value="3")

    def test_low_ram_rejects_before_query(self):
        with patch("release.Path.read_text", return_value="MemTotal: 1024 kB\nMemAvailable: 160 kB"):
            with self.assertRaisesRegex(Refused, "insufficient RAM"):
                self.swarm.check_capacity("sample")
        self.swarm.psql.assert_not_called()

    def test_low_connection_budget_rejects_start_first(self):
        with patch("release.Path.read_text", return_value="MemTotal: 1024 kB\nMemAvailable: 500 kB"):
            with self.assertRaisesRegex(Refused, "insufficient PostgreSQL connections"):
                self.swarm.check_capacity("sample")

    def test_gateway_checks_ram_without_a_database_pool(self):
        self.swarm.inspect.return_value["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"] = []
        with patch("release.Path.read_text", return_value="MemTotal: 1024 kB\nMemAvailable: 160 kB"):
            with self.assertRaisesRegex(Refused, "insufficient RAM"):
                self.swarm.check_capacity("gateway")
        with patch("release.Path.read_text", return_value="MemTotal: 1024 kB\nMemAvailable: 500 kB"):
            self.swarm.check_capacity("gateway")
        self.swarm.psql.assert_not_called()

    def test_gateway_rotates_consumer_on_rollout_and_rollback(self):
        self.swarm.image = Mock(return_value="current")
        self.swarm.check_capacity = Mock()
        self.swarm.ready = Mock()
        env = self.swarm.inspect.return_value["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"]
        for current, expected in (("a", "b"), ("b", "a")):
            with self.subTest(current=current), patch("release.run") as run_update:
                env[:] = [f"REVOCATION_DURABLE=gateway-revocations-{current}"]
                self.swarm.update("gateway", "target")
                args = run_update.call_args.args
                self.assertEqual(args[args.index("--env-add") + 1],
                                 f"REVOCATION_DURABLE=gateway-revocations-{expected}")

    def test_media_rollout_uses_same_image_with_single_stop_first_worker(self):
        self.swarm.image = Mock(return_value="current")
        self.swarm.replicas = Mock(return_value=0)
        self.swarm.check_capacity = Mock()
        self.swarm.ready = Mock()
        with patch("release.run") as run_update:
            self.swarm.update("media", "target")
            worker, api = (call.args for call in run_update.call_args_list)
            self.assertEqual(worker[-1], "ltt_media-worker")
            self.assertEqual(worker[worker.index("--update-order") + 1], "stop-first")
            self.assertEqual(worker[worker.index("--replicas") + 1], "1")
            self.assertEqual(worker[worker.index("--image") + 1], "target")
            self.assertEqual(api[-1], "ltt_media")
            self.assertEqual(api[api.index("--update-order") + 1], "start-first")
            self.assertEqual(api[api.index("--image") + 1], "target")
        self.swarm.replicas.return_value = 1
        with patch("release.run") as scale:
            self.swarm.stop_media()
            self.assertEqual([call.args[-1] for call in scale.call_args_list],
                             ["ltt_media=0", "ltt_media-worker=0"])
