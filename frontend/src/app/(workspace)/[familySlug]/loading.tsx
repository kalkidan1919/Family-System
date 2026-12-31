/** Placeholder shown inside the workspace frame while a page opens. */
export default function WorkspaceLoading() {
  const block = "rounded-2xl bg-[#EFE9DF] dark:bg-[#1C1C22]";
  return (
    <div className="animate-pulse space-y-6" role="status" aria-label="Loading">
      <div className={`h-9 w-64 max-w-full ${block}`} />
      <div className={`h-4 w-96 max-w-full ${block}`} />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`h-44 ${block}`} />
        ))}
      </div>
    </div>
  );
}
