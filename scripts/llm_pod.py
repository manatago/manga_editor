#!/usr/bin/env python3
"""AI ラフ案用のローカル LLM（Ollama）を RunPod の GPU で動かす。

Pod は使い捨て（保存場所＝Network Volume は付けない）。どのデータセンターの GPU でも
取れるので在庫切れに強い。その代わり毎回モデルをダウンロードし直す（数分）。

Ollama には合言葉が無いので、公開 URL は開けず SSH のトンネルでこの Mac からだけつなぐ。

  python3 scripts/llm_pod.py dev  --model <名前>   Pod 用意 → トンネル → アプリ起動。アプリを閉じたら Pod を削除
  python3 scripts/llm_pod.py up   --model <名前>   Pod 用意 → トンネルを張ったまま待つ（Ctrl-C でトンネルだけ閉じる）
  python3 scripts/llm_pod.py down                  Pod を削除（課金を止める）
  python3 scripts/llm_pod.py status                Pod の有無と残高
  python3 scripts/llm_pod.py gpus                  いま確保できる GPU 一覧

RUNPOD_API_KEY を環境変数か、このリポジトリ直下の .env に書いておく。
"""
import argparse
import json
import os
import shlex
import signal
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env"
REST = "https://api.runpod.io/v2"     # 2026-12 に旧 rest.runpod.io/v1 は廃止された
GRAPHQL = "https://api.runpod.io/graphql"
UA = "manga-llm/0.1"          # 既定の Python-urllib は RunPod のプロキシに弾かれる

POD_NAME = "manga-llm"        # この名前の Pod だけを自分のものとして扱う
IMAGE = "runpod/base:3.1.1-ubuntu2404"   # SSH 入りの軽い土台。Ollama は CUDA を自前で持つ
CONTAINER_DISK_GB = 80
SSH_KEY = Path.home() / ".ssh" / "manga_llm_ed25519"   # このスクリプト専用の鍵

LOCAL_PORT = 11435            # 手元で Ollama を動かしていても 11434 とぶつからないように
REMOTE_PORT = 11434
CONTEXT_LENGTH = 32768        # AI ラフ案の説明文が長いので広めに取る（既定のままだと黙って切られる）

# 30B 前後の圧縮版＋32k の文脈が余裕で載る 40GB 以上を、速さと値段の釣り合い順に
GPU_PRIORITY = [
    "NVIDIA A40",
    "NVIDIA RTX A6000",
    "NVIDIA L40S",
    "NVIDIA RTX 6000 Ada Generation",
    "NVIDIA RTX PRO 6000 Blackwell Server Edition",
    "NVIDIA A100 80GB PCIe",
]
MIN_VRAM_GB = 40


class ApiError(Exception):
    pass


# ---------------------------------------------------------------- 設定・HTTP

def load_env():
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.split(" #")[0].strip().strip('"').strip("'"))


def api_key():
    k = os.environ.get("RUNPOD_API_KEY")
    if not k:
        sys.exit(f"RUNPOD_API_KEY がありません（環境変数か {ENV_FILE} に書いてください）")
    return k


def http(method, url, headers=None, body=None, timeout=60):
    req = Request(url, data=body, method=method, headers={"User-Agent": UA, **(headers or {})})
    try:
        with urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except HTTPError as e:
        return e.code, e.read()
    except URLError as e:
        raise ApiError(f"RunPod につながりません: {e.reason}")


def rest(method, path, payload=None, timeout=60):
    body = json.dumps(payload).encode() if payload is not None else None
    headers = {"Authorization": f"Bearer {api_key()}"}
    if body:
        headers["Content-Type"] = "application/json"
    status, data = http(method, f"{REST}{path}", headers, body, timeout)
    if status == 401:
        raise ApiError("RUNPOD_API_KEY が拒否されました")
    if not 200 <= status < 300:
        detail = data[:300].decode(errors="replace")
        try:
            detail = json.loads(data).get("error", detail)
        except (json.JSONDecodeError, AttributeError):
            pass
        raise ApiError(f"RunPod API {method} {path} → HTTP {status}: {detail}")
    return json.loads(data) if data else None


def graphql(query, timeout=30):
    status, data = http("POST", f"{GRAPHQL}?api_key={api_key()}",
                        {"Content-Type": "application/json"},
                        json.dumps({"query": query}).encode(), timeout)
    if not 200 <= status < 300:
        raise ApiError(f"GraphQL → HTTP {status}")
    d = json.loads(data)
    if "errors" in d:
        raise ApiError(f"GraphQL: {json.dumps(d['errors'], ensure_ascii=False)[:200]}")
    return d["data"]


def print_balance():
    try:
        bal = (rest("GET", "/billing/balance") or {}).get("balanceAmount")
    except ApiError:
        return
    if bal is not None:
        print(f"残高 ${bal:.2f}")


# ---------------------------------------------------------------- Pod

def our_pods():
    """この名前の Pod（削除済みは除く）。一覧には SSH の接続先が載らないので、要るときは get_pod で取り直す"""
    pods = (rest("GET", "/pods") or {}).get("pods") or []
    return [p for p in pods if p.get("name") == POD_NAME and p.get("status") != "TERMINATED"]


def get_pod(pod_id):
    return rest("GET", f"/pods/{pod_id}")


def available_gpus():
    q = ('query { gpuTypes { id memoryInGb lowestPrice(input:{gpuCount:1, secureCloud:true}) '
         '{ stockStatus uninterruptablePrice } } }')
    out = []
    for g in graphql(q)["gpuTypes"]:
        lp = g.get("lowestPrice") or {}
        # MIG は GPU を切り分けた区画で、Ollama が素直に使えるとは限らないので外す
        if lp.get("stockStatus") and (g.get("memoryInGb") or 0) >= MIN_VRAM_GB and "MIG" not in g["id"]:
            out.append({"id": g["id"], "vram": g["memoryInGb"], "stock": lp["stockStatus"],
                        "price": lp.get("uninterruptablePrice")})
    return out


def gpu_candidates(preferred=None):
    avail = available_gpus()
    by_id = {g["id"]: g for g in avail}
    if preferred:
        if preferred not in by_id:
            sys.exit(f"{preferred} はいま確保できません（gpus で一覧を確認）")
        return [preferred]
    ordered = [g for g in GPU_PRIORITY if g in by_id]
    ordered += [g["id"] for g in sorted((g for g in avail if g["id"] not in ordered),
                                        key=lambda g: g["price"] or 999)]
    if not ordered:
        sys.exit("確保できる GPU がありません。時間をおいて再実行してください。")
    return ordered


def ensure_ssh_key():
    if not SSH_KEY.exists():
        SSH_KEY.parent.mkdir(mode=0o700, exist_ok=True)
        subprocess.run(["ssh-keygen", "-t", "ed25519", "-N", "", "-C", POD_NAME, "-f", str(SSH_KEY)],
                       check=True, capture_output=True)
        print(f"==> SSH 鍵を作りました: {SSH_KEY}")
    return SSH_KEY.with_suffix(".pub").read_text().strip()


def ssh_base(pod):
    # proxy 経由の SSH はポート転送ができないので、22/tcp を直接つなぐ direct だけを使う
    direct = (pod.get("ssh") or {}).get("direct")
    if pod.get("status") != "RUNNING" or not direct:
        return None
    ip, port = direct["host"], direct["port"]
    return ["ssh", "-i", str(SSH_KEY), "-p", str(port),
            "-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null",
            "-o", "LogLevel=ERROR", "-o", "ServerAliveInterval=30", f"root@{ip}"]


def ssh_run(pod, command, timeout=120, stream=False):
    base = ssh_base(pod)
    if not base:
        raise ApiError("Pod に SSH で入れません（公開 IP がまだありません）")
    if stream:   # 進み具合をそのまま見せる（モデルのダウンロードなど）
        p = subprocess.run(base + [command], timeout=timeout)
        if p.returncode != 0:
            raise ApiError(f"Pod でのコマンドが失敗しました: {command}")
        return ""
    p = subprocess.run(base + [command], capture_output=True, timeout=timeout)
    if p.returncode != 0:
        raise ApiError(f"Pod でのコマンドが失敗しました: {p.stderr.decode(errors='replace')[:300]}")
    return p.stdout.decode(errors="replace")


def wait_for(label, check, timeout, interval=5):
    deadline = time.time() + timeout
    while time.time() < deadline:
        v = check()
        if v:
            return v
        print(".", end="", flush=True)
        time.sleep(interval)
    print()
    raise ApiError(f"タイムアウト: {label}（{timeout}秒）")


def create_or_reuse_pod(gpu=None, hours=3.0):
    alive = [p for p in our_pods() if p.get("status") in ("RUNNING", "STARTING", "PROVISIONING")]
    if alive:
        print(f"==> 動いている Pod を使います: {alive[0]['id']}")
        return alive[0]["id"]
    # 止め忘れの保険: 指定時間で RunPod 側が自動で止める（GPU 課金はそこで止まる）
    stop_at = (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
    key = ensure_ssh_key()
    errors = []
    for gpu_id in gpu_candidates(gpu):   # v2 の作成は GPU を 1 種類しか指定できないので順に試す
        print(f"==> Pod を作ります: {gpu_id} …", end="", flush=True)
        try:
            pod = rest("POST", "/pods", {
                "name": POD_NAME,
                "image": IMAGE,
                "env": {"PUBLIC_KEY": key},
                "ports": ["22/tcp"],      # SSH だけ。Ollama は外に出さない
                "disk": CONTAINER_DISK_GB,
                "cloud": "SECURE",
                "gpu": {"id": gpu_id, "count": 1},
                "stopAt": stop_at,
            }, timeout=180)
        except ApiError as e:
            print(" 取れませんでした")
            errors.append(f"{gpu_id}: {e}")
            continue
        print(f" OK  {pod['id']}" + (f"  ${pod['cost']}/h" if pod.get("cost") else ""))
        print(f"    {hours:g} 時間後（{stop_at}）に自動で止まります")
        return pod["id"]
    raise ApiError("どの GPU でも Pod を作れませんでした:\n  " + "\n  ".join(errors[-4:]))


def wait_ssh(pod_id):
    print("==> SSH で入れるようになるのを待っています", end="", flush=True)

    def ok():
        pod = get_pod(pod_id)
        if pod.get("status") in ("ERROR", "EXITED", "TERMINATED"):
            raise ApiError(f"Pod が起動しませんでした（{pod.get('status')}）")
        if not ssh_base(pod):
            return None
        try:
            return pod if "ok" in ssh_run(pod, "echo ok", timeout=20) else None
        except (ApiError, subprocess.SubprocessError, OSError):
            return None
    pod = wait_for("SSH で入れない", ok, 600)
    print(" 入れました")
    return pod


SETUP = f"""
set -e
if ! command -v ollama >/dev/null; then
  echo '==> Ollama を入れています'
  (apt-get update -qq && apt-get install -y -qq zstd >/dev/null) || true
  curl -fsSL https://ollama.com/install.sh | sh >/tmp/ollama-install.log 2>&1
fi
if ! curl -sf http://127.0.0.1:{REMOTE_PORT}/api/version >/dev/null; then
  echo '==> Ollama を起動しています'
  OLLAMA_HOST=127.0.0.1:{REMOTE_PORT} OLLAMA_CONTEXT_LENGTH={CONTEXT_LENGTH} \\
  OLLAMA_KEEP_ALIVE=-1 OLLAMA_FLASH_ATTENTION=1 OLLAMA_KV_CACHE_TYPE=q8_0 \\
    nohup ollama serve >/tmp/ollama.log 2>&1 &
  for i in $(seq 60); do curl -sf http://127.0.0.1:{REMOTE_PORT}/api/version >/dev/null && break; sleep 1; done
fi
curl -sf http://127.0.0.1:{REMOTE_PORT}/api/version >/dev/null || {{ tail -20 /tmp/ollama.log; exit 1; }}
"""


def prepare(args):
    """Pod を用意し、Ollama を動かしてモデルを読み込むところまで。Pod の情報を返す。"""
    pod_id = create_or_reuse_pod(args.gpu, args.hours)
    pod = wait_ssh(pod_id)
    ssh_run(pod, SETUP, timeout=900, stream=True)
    print(f"==> モデルを用意しています: {args.model}")
    ssh_run(pod, f"ollama pull {shlex.quote(args.model)}", timeout=3600, stream=True)
    # 最初の依頼で読み込み待ちにならないよう、先に GPU へ載せておく
    print("==> モデルを GPU に読み込んでいます…", flush=True)
    ssh_run(pod, f"curl -sf http://127.0.0.1:{REMOTE_PORT}/api/generate "
                 f"-d {shlex.quote(json.dumps({'model': args.model, 'prompt': '', 'keep_alive': -1}))} >/dev/null",
            timeout=900)
    return pod


def open_tunnel(pod):
    base = ssh_base(pod)
    tunnel = subprocess.Popen(base[:-1] + ["-N", "-o", "ExitOnForwardFailure=yes",
                                           "-L", f"127.0.0.1:{LOCAL_PORT}:127.0.0.1:{REMOTE_PORT}", base[-1]])

    def ok():
        if tunnel.poll() is not None:
            raise ApiError(f"トンネルを張れませんでした（手元のポート {LOCAL_PORT} が使用中かもしれません）")
        try:
            return http("GET", f"http://127.0.0.1:{LOCAL_PORT}/api/version", timeout=5)[0] == 200
        except (ApiError, OSError):
            return False
    print("==> トンネルを張っています", end="", flush=True)
    wait_for("トンネル越しに Ollama へ届かない", ok, 60, interval=1)
    print(" つながりました")
    return tunnel


def app_env(model, reasoning=None):
    env = {"STORY_DRAFT_BASE_URL": f"http://127.0.0.1:{LOCAL_PORT}/v1", "STORY_DRAFT_MODEL": model}
    if reasoning:
        env["STORY_DRAFT_REASONING"] = reasoning
    return env


def terminate_all():
    pods = our_pods()
    for p in pods:
        rest("DELETE", f"/pods/{p['id']}")
        print(f"==> Pod {p['id']} を削除しました（課金停止）")
    return len(pods)


# ---------------------------------------------------------------- コマンド

def cmd_dev(args):
    tunnel = None
    try:
        pod = prepare(args)
        tunnel = open_tunnel(pod)
        env = {**os.environ, **app_env(args.model, args.reasoning)}
        print(f"==> アプリを起動します（AI ラフ案は {args.model} で作られます）。閉じると Pod を削除します")
        app = subprocess.Popen(["npm", "run", "dev"], cwd=ROOT, env=env)
        try:
            app.wait()
        except KeyboardInterrupt:
            app.send_signal(signal.SIGINT)
            app.wait()
    finally:
        if tunnel:
            tunnel.terminate()
        if args.keep:
            print("==> --keep なので Pod は残します。使い終わったら: python3 scripts/llm_pod.py down")
        else:
            terminate_all()
        print_balance()


def cmd_up(args):
    try:
        pod = prepare(args)
        tunnel = open_tunnel(pod)
    except BaseException:
        if our_pods():
            print("\n※ Pod は動いたまま（課金中）です。やめるなら: python3 scripts/llm_pod.py down")
        raise
    env = app_env(args.model, args.reasoning)
    print()
    print("準備できました。別のターミナルでアプリを起動してください:")
    print("    " + " ".join(f"{k}={v}" for k, v in env.items()) + " npm run dev")
    print("Ctrl-C でトンネルを閉じます（Pod は残ります）。課金を止めるには:")
    print("    python3 scripts/llm_pod.py down")
    print_balance()
    try:
        tunnel.wait()
        print("トンネルが切れました。もう一度 up すると張り直します。")
    except KeyboardInterrupt:
        tunnel.terminate()
        print("\nトンネルを閉じました（Pod は動いたままです）")


def cmd_down(args):
    if not terminate_all():
        print("Pod はありません（課金なし）")
    print_balance()


def cmd_status(args):
    pods = our_pods()
    if not pods:
        print("Pod: なし（課金なし）")
    for p in pods:
        gpu = (p.get("gpu") or {}).get("id") or ""
        print(f"Pod {p['id']}  {p.get('status')}  ${p.get('cost', '?')}/h  {gpu}  自動停止 {p.get('stopAt') or 'なし'}")
        if p.get("status") == "EXITED":
            print("    （止まっていますがディスク代が少しかかります。down で削除できます）")
    print_balance()


def cmd_gpus(args):
    avail = sorted(available_gpus(), key=lambda g: g["price"] or 999)
    top = gpu_candidates()[0] if avail else None
    print(f"=== いま確保できる GPU（{MIN_VRAM_GB}GB 以上）===")
    for g in avail:
        mark = " ← 最優先" if g["id"] == top else ""
        print(f"  ${g['price']:>6}/h  {g['vram']:>3}GB  在庫{g['stock']:<7} {g['id']}{mark}")


def main():
    load_env()
    ap = argparse.ArgumentParser(description="AI ラフ案用の LLM を RunPod で動かす")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, func, help_ in [("dev", cmd_dev, "Pod 用意→アプリ起動。閉じたら Pod を削除"),
                              ("up", cmd_up, "Pod 用意→トンネルを張って待つ")]:
        p = sub.add_parser(name, help=help_)
        p.add_argument("--model", required=True, help="Ollama のモデル名（hf.co/… の GGUF も可）")
        p.add_argument("--gpu", help='GPU を指定（例: "NVIDIA L40S"）')
        p.add_argument("--reasoning", help='考える量。"none" で考えるモードを切る（速くなる）')
        p.add_argument("--hours", type=float, default=3.0, help="この時間で Pod を自動停止する（止め忘れの保険。既定 3）")
        if name == "dev":
            p.add_argument("--keep", action="store_true", help="アプリを閉じても Pod を残す")
        p.set_defaults(func=func)
    sub.add_parser("down", help="Pod を削除").set_defaults(func=cmd_down)
    sub.add_parser("status", help="現状").set_defaults(func=cmd_status)
    sub.add_parser("gpus", help="確保できる GPU 一覧").set_defaults(func=cmd_gpus)
    args = ap.parse_args()
    try:
        args.func(args)
    except ApiError as e:
        sys.exit(f"エラー: {e}")
    except KeyboardInterrupt:
        sys.exit("\n中断しました")


if __name__ == "__main__":
    main()
