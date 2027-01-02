import PageClient from "./page-client";

export function generateStaticParams() {
  return [{ clubId: "_" }];
}

export default function Page() {
  return <PageClient />;
}
