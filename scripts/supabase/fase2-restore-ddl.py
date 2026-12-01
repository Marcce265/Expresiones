"""Preserve roles and extension ownership when restoring to a disposable cluster."""

import json
import re
import sys
from pathlib import Path


def restore_roles():
    create = re.compile(r"CREATE ROLE ([a-zA-Z_][a-zA-Z0-9_]*);")
    for line in sys.stdin:
        match = create.fullmatch(line.strip())
        if match:
            name = match.group(1)
            print(
                "DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles "
                f"WHERE rolname = '{name}') THEN CREATE ROLE {name}; END IF; END $$;"
            )
        else:
            sys.stdout.write(line)


def restore_extensions(fingerprint):
    schema = json.loads(Path(fingerprint).read_text())
    extensions = {
        name: (namespace, version, owner)
        for name, namespace, version, owner in schema["extensions"]
        if name != "plpgsql"
    }
    create = re.compile(
        r'^CREATE EXTENSION IF NOT EXISTS ("?[a-zA-Z0-9_-]+"?) WITH SCHEMA ("?[a-zA-Z0-9_]+"?);\s*$'
    )
    seen = set()
    copying = False
    for line in sys.stdin:
        if line.startswith("COPY "):
            copying = True
        elif line.strip() == r"\.":
            copying = False
        match = None if copying else create.fullmatch(line)
        if not match:
            sys.stdout.write(line)
            continue
        quoted_name, quoted_schema = match.groups()
        name = quoted_name.strip('"')
        if name not in extensions or name in seen:
            raise SystemExit("El dump contiene una declaración de extensión inesperada.")
        namespace, version, owner = extensions[name]
        if namespace != quoted_schema.strip('"') or not re.fullmatch(r"[a-zA-Z0-9_.-]+", version) or not re.fullmatch(r"[a-zA-Z0-9_]+", owner):
            raise SystemExit("Los metadatos de una extensión no son válidos.")
        print(f'SET ROLE "{owner}";')
        print(f"CREATE EXTENSION IF NOT EXISTS {quoted_name} WITH SCHEMA {quoted_schema} VERSION '{version}';")
        print("RESET ROLE;")
        seen.add(name)
    if seen != set(extensions):
        raise SystemExit("El dump y la huella enumeran extensiones distintas.")


if sys.argv[1:] == ["roles"]:
    restore_roles()
elif len(sys.argv) == 3 and sys.argv[1] == "extensions":
    restore_extensions(sys.argv[2])
else:
    raise SystemExit("Usa roles o extensions <huella.json>.")
