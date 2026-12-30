export function HeritageBackdrop() {
  return (
    <>
      {/* Ambient full-bleed edge filler so ultra-wide screens show warm blurred colors instead of empty bars */}
      <img
        src="/assets/images/hero-family.jpeg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full scale-110 object-cover object-center opacity-85 blur-2xl"
      />
      {/* Exact family portrait fitted without cropping on tablet/desktop viewports */}
      <img
        src="/assets/images/hero-family.jpeg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full object-cover object-center md:object-contain"
      />
      {/* Balanced warm dark vignette keeping foreground cards clear and easy to read */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#1B140E]/55 via-[#1B140E]/40 to-[#1B140E]/70 dark:from-[#0B0B0D]/70 dark:via-[#0B0B0D]/55 dark:to-[#0B0B0D]/80"
      />
    </>
  );
}
