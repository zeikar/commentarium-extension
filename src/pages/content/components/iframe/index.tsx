import { useState, useEffect } from "react";
import Loading from "./loading";
import { toPageUrl } from "./pageUrl";

interface IFrameProps {
  url: string;
}

const IFrame: React.FC<IFrameProps> = ({ url }) => {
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
        className={"commentarium-iframe-container" + (loading ? " hidden" : "")}
        key={pageUrl}
        src={"https://commentarium.app/comments?url=" + encodeURIComponent(pageUrl) + "&surface=extension"}
        // The host page's own policy could otherwise put its full URL in Referer.
        referrerPolicy="strict-origin"
        onLoad={onLoad}
      ></iframe>
    </>
  );
};

export default IFrame;
