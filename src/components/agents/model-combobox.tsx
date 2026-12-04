import { Search } from "lucide-react";
import type { ReactNode } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  useComboboxContext,
} from "@/components/motion/combobox";
import { useTouchCapable } from "@/lib/hooks/use-touch-capable";
import { cn } from "@/lib/utils";

function TouchModelSearch({ placeholder }: { placeholder: string }) {
  const canTouch = useTouchCapable();
  const context = useComboboxContext("TouchModelSearch");
  if (!canTouch) return null;
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
      <Search aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        type="search"
        value={context.query}
        onChange={(event) => context.setQuery(event.target.value)}
        placeholder={placeholder}
        aria-label="Filter models"
        className="h-7 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

export type ModelComboboxOption = {
  value: string;
  label: ReactNode;
  searchText?: string;
};

export function ModelCombobox({
  value,
  onValueChange,
  options,
  ariaLabel = "Model",
  placeholder = "Search models",
  side = "bottom",
  variant = "field",
  className,
  triggerClassName,
  inputClassName,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: ModelComboboxOption[];
  ariaLabel?: string;
  placeholder?: string;
  side?: "top" | "bottom";
  variant?: "field" | "inline";
  className?: string;
  triggerClassName?: string;
  inputClassName?: string;
}) {
  return (
    <Combobox
      value={value}
      onValueChange={onValueChange}
      className={cn(variant === "inline" ? "model-combobox-inline" : "model-combobox-field", className)}
    >
      <ComboboxTrigger className={cn("model-trigger h-10 px-3", triggerClassName)}>
        <ComboboxInput
          aria-label={ariaLabel}
          placeholder={placeholder}
          wrapperClassName={variant === "inline" ? "[&>svg]:hidden" : undefined}
          className={cn("h-10 text-sm", inputClassName)}
        />
      </ComboboxTrigger>
      <ComboboxContent side={side} className="w-[min(22rem,calc(100vw-24px))]">
        <TouchModelSearch placeholder={placeholder} />
        <ComboboxList ariaLabel={ariaLabel} className="min-h-0 flex-1">
          <ComboboxEmpty>
            {options.length ? "No models match that search." : "No models configured. Add one in Settings → Models."}
          </ComboboxEmpty>
          {options.map((option) => (
            <ComboboxItem
              key={option.value || "__default__"}
              value={option.value}
              textValue={option.searchText ?? (typeof option.label === "string" ? option.label : option.value)}
              keywords={[option.value]}
              className="!text-xs"
            >
              <span className="block truncate">{option.label}</span>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
