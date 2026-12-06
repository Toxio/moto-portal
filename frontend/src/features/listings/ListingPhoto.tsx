export function ListingPhoto({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="bg-secondary/40">
      {/* Use the editor’s available width on both pages so publishing keeps the preview scale. */}
      <div className="mx-auto w-[calc(100vw-4.5rem)] max-w-[min(100%,42rem)] sm:w-[calc(100vw-5.5rem)]">
        <img
          src={src}
          alt={alt}
          fetchPriority="high"
          className="mx-auto block h-auto max-h-[70svh] w-auto max-w-full object-scale-down"
        />
      </div>
    </div>
  );
}
