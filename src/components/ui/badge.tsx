import { cn } from "@/lib/utils";

export function Badge({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-teal-700 px-2 py-0.5 text-[10px] font-semibold text-white",
        className,
      )}
      {...props}
    />
  );
}
