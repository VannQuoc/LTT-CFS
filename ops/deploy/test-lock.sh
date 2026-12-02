#!/usr/bin/env bash
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export LTT_OPERATION_LOCK="$work/operation.lock"
touch "$LTT_OPERATION_LOCK"
# Replace only the command after the real flock with a local sentinel.
cat > "$work/python3" <<'EOF'
#!/usr/bin/env bash
touch "$LTT_LOCK_SENTINEL"
EOF
chmod +x "$work/python3"
export PATH="$work:$PATH" LTT_LOCK_SENTINEL="$work/entered"
exec 8<>"$LTT_OPERATION_LOCK"
flock 8
bash "$here/deploy.sh" poll 8>&- 2>"$work/log" &
waiting=$!
for _ in {1..50}; do
  if grep -Fq 'Operation lock busy' "$work/log"; then break; fi
  sleep 0.1
done
grep -Fq 'Operation lock busy' "$work/log"
test ! -e "$LTT_LOCK_SENTINEL"
flock -u 8
wait "$waiting"
test -e "$LTT_LOCK_SENTINEL"
