# Sourced by rebuild.sh and rebuild-recognizer.sh, from recognition/build.
# Each script sets `script` and `outputs` (lines of "TARGET SOURCE": TARGET
# from the site root, SOURCE from the build tree), then calls check_outputs
# before building and put_outputs after.
dry_run=false
case "${1-}" in
    --dry-run) dry_run=true ;;
    "") ;;
    *) echo "usage: $0 [--dry-run]" >&2; exit 2 ;;
esac

# Refuse any target that ownership.txt does not list as built by this script,
# so a rebuild can never overwrite a file the site owns or vendors by hand.
check_outputs() {
    echo "$outputs" | while read -r target source; do
        [ -n "$target" ] || continue
        if ! grep -qx "$target built $script" ownership.txt; then
            echo "$script: refusing to write $target: ownership.txt does not list it as built by $script" >&2
            exit 1
        fi
        if $dry_run; then echo "$target <- $source"; fi
    done
}

put_outputs() {
    echo "$outputs" | while read -r target source; do
        [ -n "$target" ] || continue
        cp "$1/$source" "../../$target"
        chmod 644 "../../$target"
    done
}
