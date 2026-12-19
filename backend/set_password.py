"""Set the admin password without placing it on a command line or in source."""

from getpass import getpass
from pathlib import Path

from argon2 import PasswordHasher
from dotenv import set_key

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


def main():
    password = getpass("New admin password (at least 12 characters) ")
    if len(password) < 12 or not password.strip():
        raise SystemExit("Enter at least 12 characters.")
    if getpass("Confirm password ") != password:
        raise SystemExit("The passwords do not match.")
    set_key(ENV_FILE, "ADMIN_PASSWORD_HASH", PasswordHasher().hash(password))
    print("Admin password updated. Restart the server to use it.")


if __name__ == "__main__":
    main()
