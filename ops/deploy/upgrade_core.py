"""Đối chiếu env và secret Swarm với phần cấu hình của stack trong checkout."""

import argparse
import ast
import json
import os
from pathlib import Path
import re
import subprocess
import sys

CORE = ("sample", "settings", "identity", "gateway", "web", "content")
# Các giá trị này do release.py chọn tại rollout.
RELEASE_ENV = {"REVOCATION_DURABLE", "CAMPUS_ENABLED", "MESSAGING_ENABLED", "MEDIA_ERASURE_ENABLED"}
LEDGER_ENV = ("ERASURE_LEDGER_ENDPOINT", "ERASURE_LEDGER_REGION", "ERASURE_LEDGER_BUCKET",
              "ERASURE_LEDGER_KEY_ID_FILE", "ERASURE_LEDGER_APP_KEY_FILE")
KEY = re.compile(r"[A-Z][A-Z0-9_]*")
NAME = re.compile(r"[a-z][a-z0-9_-]*")
INTERPOLATION = re.compile(r"\$\{([A-Z][A-Z0-9_]*)(?:(:-|-|:\?|\?)([^}]*))?\}|\$([A-Z][A-Z0-9_]*)|\$\$")


class UpgradeError(Exception):
    pass


def scalar(value):
    value = value.strip()
    if value.startswith('"'):
        return json.loads(value)
    if value.startswith("'"):
        if not value.endswith("'"):
            raise UpgradeError("Giá trị stack có dấu nháy chưa đóng.")
        return value[1:-1].replace("''", "'")
    return value.split(" #", 1)[0].rstrip()


def interpolate(value, environment):
    def substitute(match):
        if match[0] == "$$":
            return "$"
        key = match[1] or match[4]
        current = environment.get(key)
        operator = match[2]
        absent = current is None or (operator in (":-", ":?") and not current)
        if absent:
            if operator in ("?", ":?"):
                raise UpgradeError(f"Thiếu biến {key} để dựng cấu hình stack.")
            return match[3] if operator in ("-", ":-") else ""
        return current
    return INTERPOLATION.sub(substitute, value)


def blocks(lines, indent):
    """Chỉ lấy các khối mapping ở đúng độ thụt dòng, giữ khối con nguyên vẹn."""
    result = {}
    current = None
    for line in lines:
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        depth = len(line) - len(line.lstrip(" "))
        if depth == indent:
            match = re.fullmatch(r"([\w-]+|<<):\s*(.*?)\s*", line.strip())
            if not match or match[1] in result:
                raise UpgradeError("Cấu trúc stack không được hỗ trợ hoặc có khoá trùng.")
            current = match[1]
            result[current] = (match[2], [])
        elif depth > indent and current:
            result[current][1].append(line)
        else:
            raise UpgradeError("Độ thụt dòng stack không hợp lệ.")
    return result


def env_mapping(body, indent, anchors):
    result = {}
    own = set()
    for line in body:
        text = line.strip()
        depth = len(line) - len(line.lstrip(" "))
        if depth != indent or ":" not in text:
            raise UpgradeError("Environment phải dùng mapping phẳng.")
        key, value = text.split(":", 1)
        if key == "<<":
            anchor = value.strip().removeprefix("*")
            if not value.strip().startswith("*") or anchor not in anchors:
                raise UpgradeError("Không đọc được anchor environment.")
            result = {**anchors[anchor], **result}
        elif not KEY.fullmatch(key) or key in own:
            raise UpgradeError("Tên biến environment không hợp lệ hoặc trùng.")
        else:
            own.add(key)
            result[key] = scalar(value)
    return result


def secret_mapping(value, body):
    if value:
        if not value.startswith("[") or not value.endswith("]"):
            raise UpgradeError("Danh sách secret trong stack không được hỗ trợ.")
        entries = [{"source": item.strip()} for item in value[1:-1].split(",") if item.strip()]
    else:
        entries = []
        for line in body:
            text = line.strip()
            if text.startswith("- "):
                text = text[2:].strip()
                if ":" in text:
                    key, val = text.split(":", 1)
                    if key != "source":
                        raise UpgradeError("Secret phải khai báo source trước.")
                    entries.append({"source": scalar(val)})
                else:
                    entries.append({"source": scalar(text)})
            elif entries and ":" in text:
                key, val = text.split(":", 1)
                if key not in ("target", "uid", "gid", "mode"):
                    raise UpgradeError("Thuộc tính secret không được hỗ trợ.")
                entries[-1][key] = scalar(val)
            else:
                raise UpgradeError("Secret trong stack không hợp lệ.")
    result = []
    for entry in entries:
        source = entry["source"]
        target = entry.get("target", source)
        if not NAME.fullmatch(source) or not re.fullmatch(r"[a-z0-9_/.-]+", target):
            raise UpgradeError("Tên hoặc đích secret không hợp lệ.")
        result.append({**entry, "target": target})
    return result


def desired_specs(paths, environment):
    result = {}
    for path in paths:
        top = blocks(path.read_text(encoding="utf-8").splitlines(), 0)
        anchors = {}
        for name, (value, body) in top.items():
            if name.startswith("x-") and name.endswith("-env") and value.startswith("&"):
                anchors[value[1:]] = env_mapping(body, 2, anchors)
        services = blocks(top["services"][1], 2)
        for name in CORE:
            if name not in services:
                continue
            if name in result:
                raise UpgradeError(f"Service {name} xuất hiện nhiều lần.")
            props = blocks(services[name][1], 4)
            env_value, env_body = props.get("environment", ("", []))
            if env_value:
                if not env_value.startswith("*") or env_value[1:] not in anchors:
                    raise UpgradeError("Không đọc được environment của service.")
                values = anchors[env_value[1:]]
            else:
                values = env_mapping(env_body, 6, anchors)
            env = {key: interpolate(value, environment) for key, value in values.items() if key not in RELEASE_ENV}
            value, body = props.get("secrets", ("", []))
            secrets = secret_mapping(value, body)
            # External name hiện tại trùng logical key; từ chối nếu stack đổi quy tắc này.
            declarations = blocks(top.get("secrets", ("", []))[1], 2)
            for secret in secrets:
                definition = blocks(declarations.get(secret["source"], ("", []))[1], 4)
                if definition.get("external", ("", []))[0] != "true":
                    raise UpgradeError(f"Secret {secret['source']} phải là Docker secret có sẵn.")
                if "name" in definition:
                    secret["source"] = interpolate(scalar(definition["name"][0]), environment)
            result[name] = {"env": env, "secrets": secrets}
    return result


def read_bootstrap(path, environment):
    result = dict(environment)
    seen = set()
    for raw in path.read_text(encoding="utf-8").splitlines():
        text = raw.strip()
        if not text or text.startswith("#"):
            continue
        key, separator, value = text.removeprefix("export ").partition("=")
        if not separator or not KEY.fullmatch(key) or key in seen:
            raise UpgradeError("bootstrap.env có khoá sai hoặc trùng.")
        seen.add(key)
        # Đọc dữ liệu, không thực thi shell hay nội suy credential.
        if value.startswith(("'", '"')):
            try:
                value = ast.literal_eval(value)
            except (ValueError, SyntaxError):
                raise UpgradeError(f"Giá trị {key} trong bootstrap.env không hợp lệ.") from None
        else:
            value = value.split(" #", 1)[0].rstrip()
        if not isinstance(value, str) or "\n" in value or "\x00" in value:
            raise UpgradeError(f"Giá trị {key} trong bootstrap.env không hợp lệ.")
        result[key] = value
    return result


def compare(wanted, service):
    container = service["Spec"]["TaskTemplate"]["ContainerSpec"]
    current = {}
    for item in container.get("Env", []):
        key, separator, value = item.partition("=")
        if not separator or key in current:
            raise UpgradeError("Env service đang chạy có khoá sai hoặc trùng.")
        current[key] = value
    missing_env = {key: value for key, value in wanted["env"].items() if key not in current}
    different = sorted(key for key, value in wanted["env"].items() if key in current and current[key] != value)
    attached = {secret["File"]["Name"]: secret for secret in container.get("Secrets", [])}
    missing_secrets = []
    wrong_secrets = []
    for secret in wanted["secrets"]:
        actual = attached.get(secret["target"])
        if not actual:
            missing_secrets.append(secret)
        elif actual.get("SecretName") != secret["source"]:
            wrong_secrets.append(secret["source"])
    effective = {**missing_env, **current}
    problems = []
    if effective.get("APP_ENV") == "production" and "ERASURE_LEDGER_ENDPOINT" in wanted["env"]:
        problems = [key for key in LEDGER_ENV if not effective.get(key)]
        # File credential phải được gắn đúng target, không chỉ có biến _FILE.
        targets = {**{key: value.get("SecretName") for key, value in attached.items()},
                   **{secret["target"]: secret["source"] for secret in missing_secrets}}
        for key in ("ERASURE_LEDGER_KEY_ID_FILE", "ERASURE_LEDGER_APP_KEY_FILE"):
            target = effective.get(key, "").removeprefix("/run/secrets/")
            if not effective.get(key, "").startswith("/run/secrets/") or target not in targets:
                problems.append(key)
    return {"env": missing_env, "different": different, "secrets": missing_secrets,
            "wrong_secrets": wrong_secrets, "problems": sorted(set(problems))}


def docker(*args):
    result = subprocess.run(["docker", *args], text=True, encoding="utf-8",
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if result.returncode:
        raise UpgradeError("Lệnh Docker thất bại; kiểm tra trạng thái service hoặc Docker daemon.")
    return result.stdout


def secret_hint(name):
    if name.startswith("erasure_ledger_"):
        return "ops/scripts/provision-erasure-ledger; ops/runbooks/erasure.md"
    if name.startswith("identity_resend_"):
        return "ops/runbooks/identity-email.md (chưa dùng Resend thì tạo secret với giá trị disabled)"
    if name.startswith("content_") or name == "nats_content":
        return "ops/scripts/provision-content; ops/runbooks/content.md"
    return "ops/runbooks/bootstrap.md, mục cấp Docker secret"


def upgrade(wanted, check, run=docker, report=print):
    names = set(run("service", "ls", "--format", "{{.Name}}").splitlines())
    plans = []
    blocked = False
    dirty = False
    for name in CORE:
        service_name = "ltt_" + name
        if service_name not in names:
            continue
        if name not in wanted:
            raise UpgradeError(f"Thiếu spec {name} trong checkout.")
        service = json.loads(run("service", "inspect", service_name))[0]
        diff = compare(wanted[name], service)
        for key in diff["env"]:
            report(f"{name}: thiếu env {key}.")
        for key in diff["different"]:
            report(f"{name}: env {key} khác stack; giữ giá trị hiện có.")
        for secret in diff["secrets"]:
            report(f"{name}: thiếu secret {secret['source']} tại {secret['target']}.")
        for secret in diff["wrong_secrets"]:
            report(f"{name}: secret {secret} có target đang dùng secret khác; cần xử lý thủ công.")
        if diff["problems"]:
            report(f"{name}: thiếu cấu hình production {', '.join(diff['problems'])}; chạy provision-erasure-ledger theo ops/runbooks/erasure.md.")
        dirty |= bool(diff["env"] or diff["secrets"])
        blocked |= bool(diff["problems"] or diff["wrong_secrets"])
        plans.append((service_name, diff))
    # Kiểm tra toàn bộ secret trước khi cập nhật service đầu tiên.
    available = set(run("secret", "ls", "--format", "{{.Name}}").splitlines())
    for _, diff in plans:
        for secret in diff["secrets"]:
            if secret["source"] not in available:
                report(f"Chưa có Docker secret {secret['source']}; chạy {secret_hint(secret['source'])}.")
                blocked = True
    if blocked or check:
        return 1 if blocked or dirty else 0
    for service_name, diff in plans:
        args = ["service", "update", "--detach=false"]
        for secret in diff["secrets"]:
            args += ["--secret-add", ",".join([f"source={secret['source']}", f"target={secret['target']}"] +
                       [f"{key}={secret[key]}" for key in ("uid", "gid", "mode") if key in secret])]
        for key, value in diff["env"].items():
            args += ["--env-add", f"{key}={value}"]
        if len(args) > 3:
            report(f"Đang bổ sung cấu hình cho {service_name}.")
            run(*args, service_name)
    report("Cấu hình service lõi đã đủ; có thể tiếp tục deploy.")
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stack", type=Path, action="append", required=True)
    parser.add_argument("--bootstrap", type=Path, required=True)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        return upgrade(desired_specs(args.stack, read_bootstrap(args.bootstrap, os.environ)), args.check)
    except UpgradeError as error:
        print(str(error), file=sys.stderr)
        return 1
    except (OSError, ValueError, KeyError, TypeError):
        # Không chuyển tiếp lỗi Docker, JSON hay giá trị môi trường vào log.
        print("Không kiểm tra được cấu hình service lõi; xác minh stack, bootstrap.env và Docker.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
