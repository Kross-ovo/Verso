import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import "@fontsource-variable/inter";
import "@fontsource-variable/newsreader/standard.css";
import "@fontsource-variable/newsreader/standard-italic.css";
import "./base.css";
import { Loading } from "./shared";
import Journal from "./Journal";

const Studio = lazy(() => import("./Studio"));
document.documentElement.style.removeProperty("color-scheme");
const router = createBrowserRouter([
  {
    path: "/admin/*",
    element: (
      <Suspense fallback={<Loading />}>
        <Studio />
      </Suspense>
    ),
  },
  { path: "/*", element: <Journal /> },
]);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
