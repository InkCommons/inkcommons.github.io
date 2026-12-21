export class Generators {
    worker;
    reject;
    cancel() {
        this.worker?.terminate();
        this.worker = undefined;
        this.reject?.(new DOMException("Request cancelled", "AbortError"));
        this.reject = undefined;
    }
    request(op, input, progress) {
        if (this.reject)
            return Promise.reject(Error("Finish or cancel the current request first"));
        const w = (this.worker ??= new Worker(new URL("./worker.js", import.meta.url), { type: "module" }));
        return new Promise((resolve, reject) => {
            this.reject = reject;
            w.onerror = (e) => {
                this.reject = undefined;
                reject(Error(e.message));
                this.cancel();
            };
            w.onmessage = ({ data }) => {
                if (w !== this.worker)
                    return;
                if ("progress" in data) {
                    progress?.(data.progress);
                    return;
                }
                this.reject = undefined;
                if (data.error)
                    reject(Error(data.error));
                else
                    resolve(data.value);
            };
            w.postMessage({ op, input });
        });
    }
    generate(config, progress) {
        return this.request("generate", JSON.stringify(config), progress);
    }
    replay(lines) {
        return this.request("replay", lines);
    }
    async validate(lines) {
        await this.replay(lines);
        return true;
    }
    /** A verified single layout or a ZIP with one layout per selected record. */
    async exportSymLG(records) {
        const archive = records.length > 1;
        const input = this.export(records);
        const name = archive
            ? "layouts-" + records[0].config.seed + ".zip"
            : records[0].id + ".lg";
        const bytes = await this.request(archive ? "symlg-zip" : "symlg", input);
        return { name, bytes };
    }
    export(records) {
        if (!records.length)
            throw Error("Empty selection");
        for (let i = 0; i < records.length; i++) {
            const p = records[i].pair;
            if (p &&
                (p.order !== 0 ||
                    records[i + 1]?.pair?.id !== p.id ||
                    records[++i].pair?.order !== 1))
                throw Error("Export both members in presentation order");
        }
        return records.map((r) => JSON.stringify(r) + "\n").join("");
    }
}
export function attachReference(xml, r) {
    if (/<!DOCTYPE/i.test(xml))
        throw Error("Doctype is unsupported");
    const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
    const ns = "http://www.w3.org/2003/InkML";
    if (root.localName !== "ink" || root.namespaceURI !== ns)
        throw Error("Expected InkML");
    const anchor = root.firstChild;
    for (const [key, value] of [
        ["prompt-id", r.id],
        r.view.latex
            ? ["reference-latex", r.view.latex]
            : ["reference-text", r.view.plain],
    ]) {
        const type = "inkcommons:" + key;
        if (Array.from(root.children).some((n) => n.getAttribute("type") === type))
            throw Error("Already annotated");
        const entry = root.ownerDocument.createElementNS(ns, "annotation");
        entry.setAttribute("type", type);
        entry.textContent = value;
        root.insertBefore(entry, anchor);
    }
    return new XMLSerializer().serializeToString(root);
}
export async function chooseTextLocally(records, local, signal) {
    if (!records.length ||
        records.length > 32 ||
        records.some((r) => r.config.domain !== "natural-language" || r.prompt.kind !== "text"))
        throw Error("Choose between 1 and 32 generated sentences");
    signal?.throwIfAborted();
    if ((await local.availability()) !== "available")
        throw Error("Local model unavailable");
    signal?.throwIfAborted();
    const model = await local.create();
    try {
        signal?.throwIfAborted();
        const choices = records.map((r, i) => i + " " + r.view.plain).join("\n");
        const result = (await model.prompt("Choose one sentence to copy by hand. Return only its zero-based number.\n" +
            choices, { signal })).trim();
        signal?.throwIfAborted();
        if (!/^[0-9]{1,2}$/.test(result) || !records[Number(result)])
            throw Error("Invalid local selection");
        return records[Number(result)];
    }
    finally {
        model.destroy();
    }
}
