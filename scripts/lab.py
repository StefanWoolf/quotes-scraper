import base64
import json
import os
import re
import shlex
import shutil
import socket
import subprocess
import sys
from ipaddress import IPv4Address
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / ".lab"
VM_FILE = LAB / "vm-name"
PIN = LAB / "host-key.pub"
KNOWN_HOSTS = LAB / "known_hosts"
BOOTSTRAP_KEY = LAB / "bootstrap"
ADMIN_KEY = LAB / "admin"
LAST_JOB = LAB / "last-job.json"
PLAYBOOKS = ROOT / "infra" / "ansible" / "playbooks"
JOB_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
DEFAULT_URL = "https://quotes.toscrape.com/scroll"
LAUNCH_TIMEOUT = 1800


def multipass(*args, capture=False, input_text=None, timeout=300):
    executable = shutil.which("multipass.exe") or shutil.which("multipass")
    if not executable:
        raise RuntimeError("Установите Multipass и добавьте его в PATH.")
    return subprocess.run(
        [executable, *args], check=True, text=True, encoding="utf-8",
        input=input_text, stdout=subprocess.PIPE if capture else None, timeout=timeout,
    ).stdout


def vm_name():
    name = os.environ.get("LAB_VM", "quotes-scraper-lab3")
    if not re.fullmatch(r"[a-z][a-z0-9-]*[a-z0-9]", name):
        raise ValueError("Недопустимое имя LAB_VM")
    return name


def find_instance(name):
    machines = json.loads(multipass("list", "--format", "json", capture=True))["list"]
    return next((machine for machine in machines if machine["name"] == name), None)


def setup_keys():
    LAB.mkdir(mode=0o700, exist_ok=True)
    for key in (BOOTSTRAP_KEY, ADMIN_KEY):
        public = key.with_suffix(".pub")
        if not key.exists():
            subprocess.run(
                ["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key)],
                check=True,
            )
        key.chmod(0o600)
        if key.stat().st_mode & 0o077:
            raise RuntimeError("Ключам нужен каталог с UNIX-правами. В WSL используйте каталог на Linux-диске.")
        if not public.exists():
            public.write_text(
                subprocess.check_output(["ssh-keygen", "-y", "-f", str(key)], text=True),
                encoding="utf-8",
            )


def windows_ssh_proxy(address):
    if not shutil.which("multipass.exe"):
        return None
    try:
        with socket.create_connection((address, 22), timeout=3):
            return None
    except OSError:
        pass

    powershell = shutil.which("powershell.exe") or (
        "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    if not Path(powershell).is_file():
        raise RuntimeError("WSL не видит SSH VM напрямую, а PowerShell для соединения через Windows недоступен.")
    script = (ROOT / "scripts" / "windows-ssh-proxy.ps1").read_text(encoding="utf-8")
    script = script.replace("LAB_IPV4", str(IPv4Address(address)))
    payload = base64.b64encode(script.encode("utf-16-le")).decode("ascii")
    print("SSH из WSL пойдёт через сетевое соединение Windows.", flush=True)
    return shlex.join([powershell, "-NoProfile", "-NoLogo", "-NonInteractive", "-EncodedCommand", payload])


def write_inventory(address):
    key = PIN.read_text(encoding="utf-8").strip()
    KNOWN_HOSTS.write_text(f"{address} {key}\n", encoding="utf-8")
    proxy = windows_ssh_proxy(address)
    ssh_args = [
        "-o StrictHostKeyChecking=yes", "-o IdentitiesOnly=yes",
        "-o HostKeyAlgorithms=ssh-ed25519", "-o GlobalKnownHostsFile=/dev/null",
        f"-o UserKnownHostsFile={shlex.quote(str(KNOWN_HOSTS))}",
    ]
    if proxy:
        proxy_option = shlex.quote(f"ProxyCommand={proxy}")
        ssh_args.append(f"-o {proxy_option}")
    connection = {
        "ansible_host": address,
        "ansible_user": "admin",
        "ansible_ssh_private_key_file": str(ADMIN_KEY),
        "ansible_ssh_common_args": " ".join(ssh_args),
        "lab_ssh_windows_proxy": proxy is not None,
        "lab_bootstrap_key_file": str(BOOTSTRAP_KEY),
        "lab_admin_public_key": ADMIN_KEY.with_suffix(".pub").read_text(encoding="utf-8").strip(),
    }
    inventory = {"all": {"children": {"lab": {"hosts": {"quotes_lab": connection}}}}}
    (LAB / "hosts.yml").write_text(json.dumps(inventory, indent=2) + "\n", encoding="utf-8")


def provision():
    name = vm_name()
    instance = find_instance(name)
    owner = VM_FILE.read_text(encoding="utf-8").strip() if VM_FILE.exists() else None
    if owner and owner != name:
        raise RuntimeError(f"Рабочий каталог уже связан с VM {owner}")
    if instance and owner != name:
        raise RuntimeError(f"Машина {name} уже существует вне этого рабочего каталога")
    if not instance:
        PIN.unlink(missing_ok=True)
        LAST_JOB.unlink(missing_ok=True)
        cloud_init = (ROOT / "infra" / "cloud-init.yaml").read_text(encoding="utf-8")
        key = BOOTSTRAP_KEY.with_suffix(".pub").read_text(encoding="utf-8").strip()
        VM_FILE.write_text(name + "\n", encoding="utf-8")
        multipass(
            "launch", "24.04", "--name", name, "--cpus", "2", "--memory", "4G",
            "--disk", "20G", "--cloud-init", "-", "--timeout", str(LAUNCH_TIMEOUT),
            input_text=cloud_init.replace("BOOTSTRAP_PUBLIC_KEY", key),
            timeout=LAUNCH_TIMEOUT + 60,
        )
    elif instance["state"] != "Running":
        multipass("start", name)

    # Multipass читает ключ по собственному доверенному соединению при первом запуске.
    if not PIN.exists():
        multipass("exec", name, "--", "cloud-init", "status", "--wait")
        key = multipass(
            "exec", name, "--", "cat", "/etc/ssh/ssh_host_ed25519_key.pub", capture=True,
        ).split()
        if len(key) < 2 or key[0] != "ssh-ed25519":
            raise RuntimeError("Не удалось получить ED25519 host key виртуальной машины")
        PIN.write_text(" ".join(key[:2]) + "\n", encoding="utf-8")

    machine = find_instance(name)
    if not machine or not machine["ipv4"]:
        raise RuntimeError(f"Multipass не сообщил IPv4 для {name}")
    write_inventory(machine["ipv4"][0])


def destroy():
    if VM_FILE.exists():
        name = VM_FILE.read_text(encoding="utf-8").strip()
        if name != vm_name():
            raise RuntimeError(f"Для этого каталога LAB_VM должен быть {name}")
        if find_instance(name):
            multipass("delete", "--purge", name)
    if LAB.is_dir():
        shutil.rmtree(LAB)


def playbook(name, **parameters):
    if not (LAB / "hosts.yml").is_file():
        raise RuntimeError("Сначала выполните make provision.")
    ansible = Path(sys.executable).with_name("ansible-playbook")
    subprocess.run(
        [str(ansible), "-i", str(LAB / "hosts.yml"), str(PLAYBOOKS / f"{name}.yml"),
         "--extra-vars", json.dumps(parameters)],
        check=True, cwd=ROOT,
    )


def select_job(value):
    if not JOB_PATTERN.fullmatch(value):
        raise ValueError("JOB_ID должен содержать от 1 до 64 букв ASCII, цифр, дефисов или подчёркиваний")
    return value


def run_job():
    playbook(
        "run", lab_job_id=select_job(os.environ.get("JOB_ID") or uuid4().hex),
        lab_job_url=os.environ.get("URL", DEFAULT_URL), lab_last_job_file=str(LAST_JOB),
    )


def verify_job():
    job_id = os.environ.get("JOB_ID")
    latest = json.loads(LAST_JOB.read_text(encoding="utf-8")) if LAST_JOB.exists() else {}
    job_id = job_id or latest.get("job_id")
    if not job_id:
        raise RuntimeError("Сначала выполните make run или укажите JOB_ID.")
    select_job(job_id)
    playbook("verify", lab_job_id=job_id, lab_entry_id=(
        latest["entry_id"] if job_id == latest.get("job_id") else ""
    ))


def fault_test():
    playbook(
        "fault-test", lab_job_id=uuid4().hex, lab_job_url=os.environ.get("URL", DEFAULT_URL),
    )


if __name__ == "__main__":
    commands = {
        "setup": setup_keys, "provision": provision, "destroy": destroy,
        "deploy": lambda: playbook("deploy"),
        "run": run_job, "verify": verify_job, "fault-test": fault_test,
    }
    try:
        commands[sys.argv[1]]()
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
