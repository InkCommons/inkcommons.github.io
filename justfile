# InkCommons website. Run `just` to list the recipes.

set shell := ["bash", "-euo", "pipefail", "-c"]

# Checks that CI runs, in CI order (globs expand as in a shell).
checks := "inputs/build/overview.cjs cursive/build/*.cjs recognition/build/capture.cjs recognition/build/math-capture.cjs recognition/build/symbol-review.cjs recognition/build/resume-review.cjs recognition/build/review-import.test.cjs recognition/build/review-data.test.cjs recognition/build/review-suggestions.test.cjs recognition/build/math-prompts-display.cjs recognition/build/multiline-capture.cjs recognition/build/line-heldout-capture.cjs recognition/build/capture-display.cjs recognition/build/cursive-prompt.cjs recognition/build/capture-fullscreen.cjs recognition/build/one-line-capture.cjs recognition/build/school.cjs recognition/build/ownership.cjs recognition/build/gesture-settings.cjs recognition/build/demo-link.cjs recognition/build/bimodal.cjs recognition/build/progress.cjs recognition/build/progress-data.test.cjs recognition/build/formula-handoff.test.cjs recognition/build/formula-gestures.test.cjs recognition/build/formula-ui.cjs recognition/build/formula-edit-mode.cjs recognition/build/formula-edit-insert.cjs recognition/build/formula-edit-replace.cjs recognition/build/formula-fullscreen.cjs recognition/build/paper-control.cjs recognition/build/formula-mathfield.cjs recognition/build/vanishing-strokes.cjs recognition/build/evaluate.cjs recognition/build/evaluate-adapt.cjs recognition/build/evaluate-maths.cjs recognition/build/evaluate-maths-view.cjs recognition/build/lines-score.cjs recognition/build/evaluate-multiline.cjs recognition/build/evaluate-fixed-size.cjs recognition/build/evaluate-session.cjs recognition/build/path-series.test.cjs recognition/build/path.cjs recognition/build/inkml-paste.cjs recognition/build/writer-profile.cjs recognition/build/ink-tools.cjs recognition/build/pad-toolbar.cjs recognition/build/pad-layout.cjs recognition/build/pad-icons.cjs recognition/build/ink-paper-frame.cjs recognition/build/guides-frame.cjs papers/build/atlas.cjs initials/build/engine.cjs initials/build/initials.cjs methods/build/methods.cjs vendor/build/vendor.cjs vendor/build/notices.cjs tools/generators-check.cjs"

# Checks that read with the pinned preview model in recognition/demo/model/
# (`just fetch-model`). CI runs them in its model-checks job.
model_checks := "recognition/build/check.cjs recognition/build/digits.cjs recognition/build/maths.cjs recognition/build/debug.cjs recognition/build/adapt.cjs recognition/build/formula.cjs recognition/build/evaluate-maths-model.cjs recognition/build/formula-roundtrip.cjs recognition/build/inkml-open.cjs recognition/build/system-braces.cjs recognition/build/page-api.cjs"

# Checks that open the homepage. The others open the cursive player.
home_checks := "generators-check page-api atlas ink-tools pad-toolbar pad-layout ink-paper-frame guides-frame pad-icons inkml-open capture math-capture math-prompts-display multiline-capture line-heldout-capture capture-display cursive-prompt capture-fullscreen one-line-capture evaluate evaluate-adapt evaluate-maths evaluate-maths-view evaluate-multiline evaluate-fixed-size evaluate-session path inkml-paste writer-profile evaluate-maths-model check digits maths debug adapt demo-link bimodal progress formula-ui formula-edit-mode formula-edit-insert formula-edit-replace formula-fullscreen paper-control formula-mathfield formula-roundtrip formula vanishing-strokes fonts i18n navigation opentype-theme theme-typing writing-systems initials methods"

# Port of the server that `check`, `check-model` and `test` start. Empty (the
# default) lets the system pick a free port, so parallel runs never collide.
# Set CHECK_PORT only for a single run: a port already in use is an error.
check_port := env("CHECK_PORT", "")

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
# Redraw papers/world.svg from the pinned Natural Earth land file (checks its SHA-256).
world-map *source:
    node papers/build/world-map.mjs {{ source }}

# Type-check the site's JavaScript. Reports errors; CI does not fail on them.
typecheck:
    env -u GODEBUG node_modules/.bin/tsc -p tsconfig.json --pretty false

[private]
_run kind +scripts:
    #!/usr/bin/env bash
    set -uo pipefail
    # Our own server: a free port unless CHECK_PORT asks for one, and a token
    # it answers at /__check-token, so the suites never run against a server
    # that another branch or agent left on the port.
    requested="{{ check_port }}"
    if [ -n "$requested" ] && { ! [[ "$requested" =~ ^[0-9]+$ ]] || [ "$requested" -lt 1 ] || [ "$requested" -gt 65535 ]; }; then
        echo "CHECK_PORT must be a port from 1 to 65535, or unset to pick a free one: $requested" >&2
        exit 2
    fi
    work=$(mktemp -d)
    token=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
    bun tools/serve.ts "${requested:-0}" --token "$token" --port-file "$work/port" >"$work/log" 2>&1 &
    server=$!
    trap 'kill "$server" 2>/dev/null; rm -rf "$work"' EXIT
    for _ in $(seq 100); do
        [ -s "$work/port" ] && break
        kill -0 "$server" 2>/dev/null || break
        sleep 0.1
    done
    if ! [ -s "$work/port" ]; then
        echo "the check server did not start${requested:+ on port $requested}:" >&2
        cat "$work/log" >&2
        exit 1
    fi
    port=$(cat "$work/port")
    answer=$(curl -fsS --max-time 5 "http://127.0.0.1:$port/__check-token" 2>/dev/null || true)
    if [ "$answer" != "$token" ]; then
        echo "the server on port $port is not the one this run started; refusing to run the checks against it" >&2
        exit 1
    fi
    echo "check server: http://127.0.0.1:$port/ ($(pwd))"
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
