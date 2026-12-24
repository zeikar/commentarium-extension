import {
  type ComponentPropsWithoutRef,
  type RefObject,
  useEffect,
  useRef,
} from "react";
import { isTrustedEvent } from "./trusted";
import { useSight } from "./useSight";

interface SeenButtonProps extends ComponentPropsWithoutRef<"button"> {
  context: RefObject<HTMLElement>; // all of what says what the button is for
  question: string;
  hasFocus?: boolean; // from the beginning
  onClick: () => Promise<void>; // rejects when it could not be saved
}

/**
 * For what outlasts the page: only the user changes that, never a script, and
 * no page may trick them into it. When it can't be sure that they have seen
 * what they press, the browser asks them. That is also so on a page that has a
 * filter on everything, where the button must still work.
 */
export default function SeenButton({
  context,
  question,
  hasFocus,
  onClick,
  ...props
}: SeenButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  const isSeen = useSight(context);
  useEffect(() => {
    if (hasFocus) button.current!.focus({ preventScroll: true });
  }, []);
  const save = () =>
    onClick().catch((e) => {
      if (__DEV__) console.log("[settings] write failed", e);
      // As when Chrome has updated the extension while this page was open.
      alert(
        "Commentarium could not save this. Reload the page first, then try again."
      );
    });
  return (
    <button
      ref={button}
      onClick={(event) => {
        if (isTrustedEvent(event) && (isSeen() || confirm(question))) save();
      }}
      {...props}
    />
  );
}
