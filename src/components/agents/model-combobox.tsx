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
  className?: string;
  triggerClassName?: string;
  inputClassName?: string;
}) {
  return (
    <Combobox value={value} onValueChange={onValueChange} className={className}>
      <ComboboxTrigger className={cn("h-10 px-3", triggerClassName)}>
        <ComboboxInput
          aria-label={ariaLabel}
          placeholder={placeholder}
          className={cn("h-10 text-sm", inputClassName)}
        />
      </ComboboxTrigger>
      <ComboboxContent side={side} className="w-[min(22rem,calc(100vw-24px))]">
        <ComboboxList ariaLabel={ariaLabel}>
          <ComboboxEmpty>No models match that search.</ComboboxEmpty>
          {options.map((option) => (
            <ComboboxItem
              key={option.value || "__default__"}
              value={option.value}
              textValue={option.searchText ?? (typeof option.label === "string" ? option.label : option.value)}
              keywords={[option.value]}
              className="text-sm"
            >
              {option.label}
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
