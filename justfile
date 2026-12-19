# InkCommons website. Run `just` to list the recipes.

set shell := ["bash", "-euo", "pipefail", "-c"]

# Checks that CI runs, in CI order (globs expand as in a shell).
checks := "cursive/build/*.cjs recognition/build/capture.cjs recognition/build/math-capture.cjs recognition/build/multiline-capture.cjs recognition/build/capture-display.cjs recognition/build/school.cjs recognition/build/gesture-settings.cjs recognition/build/demo-link.cjs recognition/build/formula-ui.cjs recognition/build/formula-fullscreen.cjs recognition/build/paper-control.cjs recognition/build/formula-mathfield.cjs recognition/build/vanishing-strokes.cjs recognition/build/evaluate.cjs recognition/build/evaluate-adapt.cjs recognition/build/evaluate-maths.cjs recognition/build/evaluate-maths-view.cjs recognition/build/lines-score.cjs recognition/build/evaluate-multiline.cjs recognition/build/pad-toolbar.cjs recognition/build/pad-layout.cjs recognition/build/ink-paper-frame.cjs papers/build/atlas.cjs initials/build/engine.cjs initials/build/initials.cjs methods/build/methods.cjs vendor/build/vendor.cjs"

# Checks that read with the pinned preview model in recognition/demo/model/
# (`just fetch-model`). CI runs them in its model-checks job.
model_checks := "recognition/build/check.cjs recognition/build/digits.cjs recognition/build/maths.cjs recognition/build/debug.cjs recognition/build/adapt.cjs recognition/build/formula.cjs recognition/build/evaluate-maths-model.cjs recognition/build/formula-roundtrip.cjs recognition/build/inkml-open.cjs"

# Checks that open the homepage. The others open the cursive player.
home_checks := "atlas pad-toolbar pad-layout ink-paper-frame inkml-open capture math-capture multiline-capture capture-display evaluate evaluate-adapt evaluate-maths evaluate-maths-view evaluate-multiline evaluate-maths-model check digits maths debug adapt demo-link formula-ui formula-fullscreen paper-control formula-mathfield formula-roundtrip formula vanishing-strokes fonts i18n navigation opentype-theme theme-typing writing-systems initials methods"

# Port used by `check` and `test` for their own server.
check_port := env("CHECK_PORT", "8765")

# List the recipes.
default:
    @just --list --unsorted

# Install TypeScript, Playwright and Chromium. CI adds `--with-deps`.
install *flags:
    bun install --frozen-lockfile
    node_modules/.bin/playwright install {{ flags }} chromium

# Serve the site on http://127.0.0.1:PORT/ (no build step).
serve port="8000":
    bun tools/serve.ts {{ port }}

# Run every check that CI runs, in the same order.
check:
    @just _run all {{ checks }}

# Download the pinned preview model and check every file's SHA-256.
fetch-model:
    sh tools/fetch-model.sh

# Run the checks that need the preview model, as CI does.
check-model: fetch-model
    @just _run all {{ model_checks }}

# Run the Playwright suites: those CI runs, or the given scripts.
test *suites:
    @just _run browser {{ if suites == "" { checks } else { suites } }}

# TypeScript 7 is a Go binary: a GODEBUG setting removed from Go makes it abort, so drop it.
# Type-check the site's JavaScript. Reports errors; CI does not fail on them.
typecheck:
    env -u GODEBUG node_modules/.bin/tsc -p tsconfig.json --pretty false

[private]
_run kind +scripts:
    #!/usr/bin/env bash
    set -uo pipefail
    port={{ check_port }}
    bun tools/serve.ts "$port" >/dev/null 2>&1 &
    server=$!
    trap 'kill "$server" 2>/dev/null' EXIT
    for _ in $(seq 100); do
        curl -fs -o /dev/null "http://127.0.0.1:$port/" && break
        sleep 0.1
    done
    curl -fsS -o /dev/null "http://127.0.0.1:$port/" || { echo "server did not start on port $port" >&2; exit 1; }
    group() { if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::$1::${2:-}"; else [ "$1" = group ] && echo "== $2"; fi; true; }
    failed=()
    for script in {{ scripts }}; do
        name=$(basename "$script" .cjs)
        # `test` keeps the suites that drive a browser.
        if [ "{{ kind }}" = browser ] && ! grep -q 'require("playwright")' "$script"; then continue; fi
        case " {{ home_checks }} " in
            *" $name "*) url=http://127.0.0.1:$port/ ;;
            *) url=http://127.0.0.1:$port/cursive/ ;;
        esac
        group group "$name"
        # A cold browser start can exceed a check's locator timeout once.
        if ! node "$script" "$url" && ! node "$script" "$url"; then
            [ -n "${GITHUB_ACTIONS:-}" ] && echo "::error::$name failed twice"
            failed+=("$name")
        fi
        group endgroup
    done
    if [ ${#failed[@]} -gt 0 ]; then
        echo "Failed: ${failed[*]}" >&2
        exit 1
    fi
