import { useState, useEffect } from "react";
import Loading from "./loading";
import { toPageUrl } from "./pageUrl";

interface IFrameProps {
  url: string;
  iframeRef?: React.Ref<HTMLIFrameElement>;
}

const IFrame: React.FC<IFrameProps> = ({ url, iframeRef }) => {
  const pageUrl = toPageUrl(url);
  const [loading, setLoading] = useState(true);

  function onLoad() {
    setLoading(false);
  }

  // This code will run whenever the page changes
  useEffect(() => {
    setLoading(true);
  }, [pageUrl]);

  // first render
  if (pageUrl === "") {
    return <div className="commentarium-iframe-container">No URL</div>;
  }
  return (
    <>
      {loading ? <Loading /> : null}
      <iframe
        // No class for the loading state: many sites have their own rule for a
        // name like "hidden", and an iframe that is not shown can't take the
        // keyboard focus, which it may get before it has loaded.
        className="commentarium-iframe-container"
        key={pageUrl}
        ref={iframeRef}
        // anchors=1 says that this version has the bridge (../panel/bridge.ts),
        // controls=right where its buttons lie over the web app's bar.
        src={"https://commentarium.app/comments?url=" + encodeURIComponent(pageUrl) + "&surface=extension&anchors=1&controls=right"}
        // The host page's own policy could otherwise put its full URL in Referer.
        referrerPolicy="strict-origin"
        onLoad={onLoad}
      ></iframe>
    </>
  );
};

export default IFrame;
