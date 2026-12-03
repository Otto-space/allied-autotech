"use client";

import dynamic from "next/dynamic";

const SupportWidget = dynamic(
  () => import("./support-widget").then((module) => module.SupportWidget),
  { ssr: false },
);

const LearningCompanion = dynamic(
  () =>
    import("./learning/learning-companion").then((module) => module.LearningCompanion),
  { ssr: false },
);

export function SupportRuntime() {
  return (
    <>
      <SupportWidget />
      <LearningCompanion />
    </>
  );
}
