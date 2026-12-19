"""Set the admin password without placing it on a command line or in source."""

from getpass import getpass
from pathlib import Path

from argon2 import PasswordHasher
from dotenv import set_key

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


def main():
    password = getpass("新的管理员密码（至少 12 位） ")
    if len(password) < 12 or not password.strip():
        raise SystemExit("密码太短")
    if getpass("再次输入 ") != password:
        raise SystemExit("两次密码不一致")
    set_key(ENV_FILE, "ADMIN_PASSWORD_HASH", PasswordHasher().hash(password))
    print("管理员密码已更新，重启服务后生效。")


if __name__ == "__main__":
    main()
