import { lazy, Suspense, useEffect, useState } from "react";
import { read } from "./io";
import { asset, kind, type Props } from "./types";
import { t } from "./strings";
import { ImageView } from "./image";
const search = new URL(import.meta.url).search;
const Editor = lazy(
  () =>
    import(asset + "chunks/editor.js" + search) as Promise<
      typeof import("./editor")
    >,
);
const Office = lazy(
  () =>
    import(asset + "chunks/office.js" + search) as Promise<
      typeof import("./office")
    >,
);
const Documents = lazy(
  () =>
    import(asset + "chunks/documents.js" + search) as Promise<
      typeof import("./documents")
    >,
);
export default function Workspace({
  guard,
  ...p
}: Props & { guard: React.RefObject<null | (() => boolean)> }) {
  const [entry] = useState(p.entry),
    k = kind(entry.name);
  const [blob, B] = useState<Blob>(),
    [error, E] = useState(""),
    [retry, R] = useState(0);

  useEffect(() => {
    const c = new AbortController();
    E("");
    B(undefined);
    read(entry, (k === "text" ? 4 : k === "pdf" ? 96 : 48) * 1048576, c.signal)
      .then((b) => {
        if (!c.signal.aborted) B(b);
      })
      .catch((e) => {
        if (!c.signal.aborted) E(e.message);
      });
    return () => c.abort();
  }, [entry, k, retry]);
  return (
    <>
      {k === "image" ? (
        <ImageView
          {...p}
          entry={entry}
          blob={blob}
          loadError={error}
          retryLoad={() => R((x) => x + 1)}
        />
      ) : error ? (
        <p role="alert">
          {error} <button onClick={() => R((x) => x + 1)}>{t("retry")}</button>
        </p>
      ) : !blob ? (
        <p role="status">{t("loading")}</p>
      ) : (
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
          {k === "text" ? (
            <Editor {...p} entry={entry} blob={blob} guard={guard} />
          ) : k === "docx" || k === "xlsx" || k === "pptx" ? (
            <Office {...p} entry={entry} blob={blob} format={k} guard={guard} />
          ) : (
            <Documents blob={blob} kind={k} />
          )}
        </Suspense>
      )}
    </>
  );
}
