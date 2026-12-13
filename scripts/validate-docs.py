#!/usr/bin/env python3
"""Validador Documentation-as-Code para Pulpería Fiado.

Valida todos los archivos Markdown dentro de `docs/`:
- Apertura de frontmatter YAML en la línea 1 (`---`) y cierre (`---`).
- Claves obligatorias: `title`, `slug` (kebab-case en minúsculas) y `description`.
- Presencia de exactamente un encabezado principal `# ` fuera de bloques de código.
- Existencia real en disco de todos los enlaces relativos en `docs/*.md` y `README.md`.

Termina con código de salida 1 si detecta algún error, o 0 si todo es válido.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
ROOT_README = ROOT / "README.md"

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")
EXTERNAL_SCHEMES = ("http://", "https://", "mailto:", "tel:")


def strip_fenced_code_blocks(lines: list[str]) -> list[tuple[int, str]]:
    """Devuelve (num_linea, texto) excluyendo líneas dentro de bloques ``` o ~~~."""
    result: list[tuple[int, str]] = []
    in_fence = False
    fence_char = ""
    for idx, line in enumerate(lines, start=1):
        stripped = line.lstrip()
        if not in_fence:
            if stripped.startswith("```") or stripped.startswith("~~~"):
                in_fence = True
                fence_char = stripped[:3]
                continue
            result.append((idx, line))
        else:
            if stripped.startswith(fence_char):
                in_fence = False
                fence_char = ""
    return result


def parse_frontmatter(path: Path, lines: list[str], errors: list[str]) -> int:
    """Valida el frontmatter YAML y devuelve el índice de línea posterior al cierre."""
    rel = path.relative_to(ROOT)
    if not lines or lines[0].strip() != "---":
        errors.append(f"{rel}: línea 1 debe iniciar con '---' para abrir el frontmatter YAML.")
        return 0

    end_idx = None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            end_idx = i
            break

    if end_idx is None:
        errors.append(f"{rel}: falta la línea de cierre '---' del frontmatter YAML.")
        return 0

    fm_lines = lines[1:end_idx]
    fields: dict[str, str] = {}
    for offset, raw in enumerate(fm_lines, start=2):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if ":" not in raw:
            errors.append(f"{rel}:{offset}: línea de frontmatter inválida (se esperaba 'clave: valor').")
            continue
        key, value = raw.split(":", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        fields[key] = value

    for required in ("title", "slug", "description"):
        if required not in fields or not fields[required]:
            errors.append(f"{rel}: falta el campo obligatorio '{required}' en el frontmatter YAML.")

    slug = fields.get("slug", "")
    if slug and not SLUG_RE.match(slug):
        errors.append(
            f"{rel}: 'slug' inválido ('{slug}'). Debe estar en minúsculas y separado por guiones."
        )

    return end_idx + 1


def validate_headings(path: Path, body_lines: list[str], start_line: int, errors: list[str]) -> None:
    """Valida que exista exactamente un encabezado principal `# ` fuera de bloques de código."""
    rel = path.relative_to(ROOT)
    visible = strip_fenced_code_blocks(body_lines)
    h1_lines = [
        start_line + idx - 1
        for idx, line in visible
        if line.startswith("# ") and len(line.strip()) > 2
    ]
    if len(h1_lines) == 0:
        errors.append(f"{rel}: debe contener un encabezado principal '# '.")
    elif len(h1_lines) > 1:
        lines_str = ", ".join(str(n) for n in h1_lines)
        errors.append(f"{rel}: debe contener un único encabezado '# ' (encontrados en líneas {lines_str}).")


def validate_relative_links(path: Path, lines: list[str], start_line: int, errors: list[str]) -> None:
    """Valida que todos los enlaces relativos en Markdown apunten a rutas existentes."""
    rel = path.relative_to(ROOT)
    visible = strip_fenced_code_blocks(lines)
    for idx, line in visible:
        # Eliminar spans inline de código `...` para evitar falsos positivos
        cleaned = re.sub(r"`[^`]*`", "", line)
        for match in LINK_RE.finditer(cleaned):
            raw_target = match.group(1).strip()
            # Quitar título opcional de Markdown: (ruta "titulo")
            target = raw_target.split()[0].strip("<>")
            if not target or target.startswith("#") or target.startswith(EXTERNAL_SCHEMES):
                continue

            # Separar ancla (#seccion) y query string
            target_path = target.split("#", 1)[0].split("?", 1)[0]
            if not target_path:
                continue

            target_path = unquote(target_path)
            resolved = (path.parent / target_path).resolve()
            if not resolved.exists():
                line_no = start_line + idx - 1
                errors.append(
                    f"{rel}:{line_no}: enlace relativo roto -> '{target}' (no existe '{resolved.relative_to(ROOT) if resolved.is_relative_to(ROOT) else resolved}')."
                )


def main() -> int:
    errors: list[str] = []

    if not DOCS_DIR.is_dir():
        print(f"ERROR: No existe el directorio '{DOCS_DIR.relative_to(ROOT)}'.", file=sys.stderr)
        return 1

    doc_files = sorted(DOCS_DIR.rglob("*.md"))
    if not doc_files:
        print("ERROR: No se encontraron archivos .md dentro de 'docs/'.", file=sys.stderr)
        return 1

    for doc_path in doc_files:
        lines = doc_path.read_text(encoding="utf-8").splitlines()
        body_start = parse_frontmatter(doc_path, lines, errors)
        body_lines = lines[body_start:]
        validate_headings(doc_path, body_lines, body_start + 1, errors)
        validate_relative_links(doc_path, body_lines, body_start + 1, errors)

    if ROOT_README.is_file():
        readme_lines = ROOT_README.read_text(encoding="utf-8").splitlines()
        validate_relative_links(ROOT_README, readme_lines, 1, errors)

    if errors:
        print("Falló la validación Documentation-as-Code:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"OK: {len(doc_files)} documentos en docs/ y README.md validados correctamente "
        "(frontmatter YAML, encabezado único H1 y enlaces relativos)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
