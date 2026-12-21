import { cn } from "@/lib/utils"
import { Loader2Icon } from "lucide-react"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  const isHidden = props["aria-hidden"] === true || props["aria-hidden"] === "true"
  return (
    <Loader2Icon
      data-slot="spinner"
      role={isHidden ? undefined : "status"}
      aria-label={isHidden ? undefined : "กำลังโหลด"}
      className={cn("size-4 animate-spin motion-reduce:animate-none", className)}
      {...props}
    />
  )
}

export { Spinner }
