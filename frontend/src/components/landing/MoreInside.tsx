"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { HEADING, Reveal, SECTION } from "./Reveal";

const MORE = [
  ["Invitations with answers", "Invite guests to a gathering, see who is coming, and send them directions."],
  ["A next keeper", "Name the relative who will look after the archive after you."],
  ["The right access for each person", "Decide who can view, who can add, and who can approve."],
  ["Changes you can trust", "Suggested changes to the tree wait for review before they become history."],
  ["Take it with you", "Download your family's archive on any paid plan."],
  ["A stronger lock", "Add two-step sign-in and see every device that is using your account."],
];

/** Everything else worth knowing, as a plain readable list. */
export function MoreInside() {
  const { tr } = useLanguage();
  return (
    <section id="more" className="scroll-mt-16 bg-white pt-20 dark:bg-[#111115] sm:pt-28">
      <div className={SECTION}>
        <Reveal><h2 className={`${HEADING} max-w-5xl`}>{tr("And the quiet things that hold it together")}</h2></Reveal>
        <dl className="mt-10 grid gap-x-12 md:grid-cols-2">
          {MORE.map(([name, text]) => (
            <div key={name} className="group border-t border-[#E4DDD0] py-5 transition-colors hover:border-brand dark:border-[#2D2D34]">
              <dt className="font-serif text-xl font-semibold transition-transform duration-300 group-hover:translate-x-1.5">{tr(name)}</dt>
              <dd className="mt-1 text-[15.5px] leading-relaxed text-[#5F574D] dark:text-[#B9AA95]">{tr(text)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
