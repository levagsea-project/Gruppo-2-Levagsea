// Two client routes (/ and /regole): a history listener instead of a router dependency.
import { useEffect, useState } from "react";
import { appPath, at } from "./base";

/** The page's route («/regole»), whatever prefix the page is served under; navigate() takes a route too. */
export function usePath(): [string, (to: string) => void] {
  const [path, setPath] = useState(() => appPath(window.location.pathname));
  useEffect(() => {
    const onPop = () => setPath(appPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const navigate = (to: string) => {
    if (at(to) !== window.location.pathname) window.history.pushState(null, "", at(to));
    setPath(to);
  };
  return [path, navigate];
}
