import Link from "next/link";
import { TopNavigation } from "@/components/layout/TopNavigation";
import { PredictChallenges } from "@/components/challenge/PredictChallenges";

export const dynamic = "force-dynamic";

export default function ChallengesPage() {
  return (
    <div className="min-h-screen">
      <TopNavigation>
        <Link href="/playground" className="btn-primary text-[13px]">
          Open workspace
        </Link>
      </TopNavigation>

      <main id="main" className="mx-auto w-full max-w-[1000px] px-4 py-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
          Predict before you run
        </h1>
        <p className="mt-1 max-w-xl text-[13px] text-slate-400">
          Commit to an answer first. Then execute the same program in the visualizer and check
          whether the memory agrees with your mental model.
        </p>
        <PredictChallenges />
      </main>
    </div>
  );
}
