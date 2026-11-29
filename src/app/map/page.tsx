"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui";

const FarmMap = dynamic(() => import("@/components/farm-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[calc(100dvh-4rem-4.5rem-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-4rem)] w-full rounded-none" />,
});

export default function MapPage() {
  const sp = useSearchParams();
  return <FarmMap initialFeatureId={sp.get("feature") ?? undefined} />;
}
