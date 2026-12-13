import { Icon, Button } from "@panasms/ui";
import { mdiArrowLeft, mdiDownloadOutline } from "@mdi/js";
import { content } from "./io";
import { Component, lazy, Suspense, useState, useRef } from "react";
import { registerModule } from "@panasms/runtime";
import { mdiFileEyeOutline } from "@mdi/js";
import { asset, kind, type Props } from "./types";
import { t } from "./strings";
let sequence = 0;
function loadWorkspace(search: string) {
  return lazy(
    () =>
      import(asset + "workspace.js" + search) as Promise<
        typeof import("./workspace")
      >,
  );
}
const InitialWorkspace = loadWorkspace("");
class Boundary extends Component<
  { children: React.ReactNode; retry: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p role="alert">
        {t("error")}{" "}
        <Button type="button" onClick={this.props.retry}>
          {t("retry")}
        </Button>
      </p>
    ) : (
      this.props.children
    );
  }
}
function FileViewer(p: Props) {
  const [entry] = useState(p.entry);
  const guard = useRef<null | (() => boolean)>(null);
  const [{ Workspace, key }, setWorkspace] = useState(() => ({
    Workspace: InitialWorkspace,
    key: 0,
  }));
  function retry() {
    const key = ++sequence;
    setWorkspace({ Workspace: loadWorkspace("?retry=" + key), key });
  }
  return (
    <section className="vw panel">
      <header className="vw-header">
        <Button
          className="vw-header-action"
          title={t("back")}
          aria-label={t("back")}
          type="button"
          onClick={() => {
            if (!guard.current || guard.current()) p.close();
          }}
        >
          <Icon path={mdiArrowLeft} size={20} />
          <span>{t("folder")}</span>
        </Button>
        <h1>{entry.name}</h1>
        <a
          className="button vw-header-action"
          data-tooltip={t("download")}
          aria-label={t("download")}
          href={content(entry)}
          download={entry.name}
        >
          <Icon path={mdiDownloadOutline} size={20} />
          <span>{t("get")}</span>
        </a>
      </header>
      <Boundary key={key} retry={retry}>
        <Suspense fallback={<p role="status">{t("loading")}</p>}>
          <Workspace {...p} entry={entry} guard={guard} />
        </Suspense>
      </Boundary>
    </section>
  );
}
const module = {
  id: "viewers",
  title: t("title"),
  icon: mdiFileEyeOutline,
  memberAccess: true,
  fileViewer: {
    accepts: (name: string) => !!kind(name),
    component: FileViewer,
  },
};
registerModule(module);
