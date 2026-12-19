import { useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";

type Props = {
  choices: string[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
};

export function CategoryInput({ choices, value, disabled, onChange }: Props) {
  const id = useId();
  const listId = id + "-options";
  const input = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const [mode, setMode] = useState<"all" | "filter" | "closed">("closed");
  const [active, setActive] = useState(-1);
  const name = value.trim();
  const options = choices.filter(
    (choice) =>
      mode !== "filter" || choice.toLowerCase().includes(name.toLowerCase()),
  );
  const adding = name && !choices.includes(name);
  if (adding) options.push(name);
  const open = mode !== "closed" && !disabled && options.length > 0;

  function show(next: typeof mode) {
    setActive(-1);
    setMode(next);
  }
  function choose(choice: string) {
    onChange(choice);
    show("closed");
  }

  useLayoutEffect(() => {
    if (!open) return;
    const el = menu.current!;
    function place() {
      const rect = input.current!.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop || 0;
      const below =
        top + (viewport?.height || window.innerHeight) - rect.bottom;
      const above = rect.top - top;
      const flip = below < 210 && above > below;
      el.classList.toggle("above", flip);
      el.style.maxHeight =
        Math.min(222, Math.max(80, (flip ? above : below) - 16)) + "px";
    }
    place();
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = menu.current!;
    const index = active >= 0 ? active : options.indexOf(value);
    const option = el.children[index] as HTMLElement | undefined;
    if (!option) el.scrollTop = 0;
    else if (option.offsetTop < el.scrollTop) el.scrollTop = option.offsetTop;
    else if (
      option.offsetTop + option.offsetHeight >
      el.scrollTop + el.clientHeight
    )
      el.scrollTop = option.offsetTop + option.offsetHeight - el.clientHeight;
  }, [active, open, value]);

  return (
    <div className="field category">
      <label htmlFor={id}>Category</label>
      <div className="category-control">
        <input
          id={id}
          ref={input}
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={
            open && active >= 0 ? listId + active : undefined
          }
          maxLength={36}
          value={value}
          disabled={disabled}
          onFocus={(e) => {
            e.target.select();
            show("all");
          }}
          onClick={() => {
            if (!open) show("all");
          }}
          onBlur={() => show("closed")}
          onChange={(e) => {
            onChange(e.target.value);
            show("filter");
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) {
              e.stopPropagation();
              return;
            }
            if (e.key === "Escape" && open) {
              e.stopPropagation();
              show("closed");
            } else if (e.key === "Enter" && open) {
              e.preventDefault();
              if (options[active]) choose(options[active]);
              else show("closed");
            } else if (
              options.length &&
              (e.key === "ArrowDown" || e.key === "ArrowUp")
            ) {
              e.preventDefault();
              if (!open) setMode("all");
              const step = e.key === "ArrowDown" ? 1 : -1;
              const start = active < 0 && step < 0 ? 0 : active;
              setActive((start + step + options.length) % options.length);
            }
          }}
        />
        <button
          type="button"
          className="category-toggle"
          aria-label="Toggle options"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            input.current?.focus({ preventScroll: true });
            show(open ? "closed" : "all");
          }}
        >
          <ChevronDown />
        </button>
        {open && (
          <ul
            id={listId}
            ref={menu}
            role="listbox"
            aria-label="Existing categories"
          >
            {options.map((choice, i) => {
              const isNew = adding && choice === name;
              const selected = !isNew && choice === value;
              return (
                <li
                  key={choice}
                  id={listId + i}
                  role="option"
                  aria-selected={selected}
                  className={active === i ? "active" : ""}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(choice)}
                >
                  <span>{choice}</span>
                  {selected ? <Check /> : isNew ? <Plus /> : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
