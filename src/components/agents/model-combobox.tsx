import type { ReactNode } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/motion/combobox";
import { cn } from "@/lib/utils";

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
        <ComboboxList ariaLabel={ariaLabel}>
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
